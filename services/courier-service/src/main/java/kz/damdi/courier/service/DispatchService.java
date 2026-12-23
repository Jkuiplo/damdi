package kz.damdi.courier.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;
import kz.damdi.courier.api.ApiException;
import kz.damdi.courier.api.dto.AssignmentDto;
import kz.damdi.courier.api.dto.DispatchAlertDto;
import kz.damdi.courier.api.dto.DispatchDetailsDto;
import kz.damdi.courier.api.dto.OfferDto;
import kz.damdi.courier.api.dto.OrderUpdate;
import kz.damdi.courier.client.OrderClient;
import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.config.DamdiProperties;
import kz.damdi.courier.domain.Assignment;
import kz.damdi.courier.domain.Courier;
import kz.damdi.courier.repository.AssignmentRepository;
import kz.damdi.courier.repository.CourierRepository;
import kz.damdi.courier.repository.DispatchStore.Dispatch;
import kz.damdi.courier.repository.DispatchStore.Offer;
import kz.damdi.courier.repository.DispatchStore;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * Who delivers an order: taking it from the list, offers to the nearest courier one after the
 * other, giving an order back, and admin reassignment.
 *
 * order-service owns the order and its status; it has the final say on its courier
 * (assign / unassign / reassign there are conditional, so two couriers can never both get it).
 * This service owns the offers and keeps its own copy of the assignment for tracking.
 *
 * Concurrency, in short (details in docs/architecture.md, "Courier assignment"):
 * every change for one order first locks that order's dispatch row, so requests and the expiry
 * job on any number of replicas take turns per order. The database adds hard limits on top:
 * one open offer per order and per courier, one current assignment per order.
 */
@Service
public class DispatchService {

    private static final Logger log = LoggerFactory.getLogger(DispatchService.class);

    public static final String WAITING = "WAITING";
    public static final String OFFERING = "OFFERING";
    public static final String ASSIGNED = "ASSIGNED";
    public static final String NOBODY_ACCEPTED = "NOBODY_ACCEPTED";
    public static final String CLOSED = "CLOSED";

    /** Nearest couriers tried per offer: the nearest may just have got another order's offer. */
    private static final int CANDIDATES_PER_TRY = 5;
    /** Orders the expiry job handles per run (per replica), one transaction each. */
    private static final int JOB_BATCH = 20;

    private final DispatchStore store;
    private final AssignmentRepository assignments;
    private final CourierRepository couriers;
    private final CourierService courierService;
    private final OrderClient orderClient;
    private final DamdiProperties.Dispatch settings;
    private final Clock clock;
    private final TransactionTemplate tx;

    public DispatchService(DispatchStore store, AssignmentRepository assignments, CourierRepository couriers,
                           CourierService courierService, OrderClient orderClient, DamdiProperties props,
                           Clock clock, PlatformTransactionManager transactionManager) {
        this.tx = new TransactionTemplate(transactionManager);
        this.store = store;
        this.assignments = assignments;
        this.couriers = couriers;
        this.courierService = courierService;
        this.orderClient = orderClient;
        this.settings = props.dispatch();
        this.clock = clock;
    }

    // ---- order-service tells us about the order ----

    /** Idempotent: order-service may send the same update twice. */
    @Transactional
    public void orderUpdated(OrderUpdate u) {
        Instant now = clock.instant();
        switch (u.status()) {
            case "PREPARING", "READY" -> {
                boolean offerNow = "READY".equals(u.status()) || "PREPARING".equalsIgnoreCase(settings.trigger());
                String status = u.courierId() != null ? ASSIGNED : offerNow ? OFFERING : WAITING;
                boolean isNew = store.insertIfAbsent(new Dispatch(u.orderId(), status, u.restaurantId(),
                    u.customerId(), u.restaurantName(), u.restaurantAddress(), u.pickupLat(), u.pickupLng(),
                    u.dropoffAddress(), u.dropoffLat(), u.dropoffLng(), u.cashToCollectMinor(), now, now));
                Dispatch d = store.lock(u.orderId()).orElseThrow();
                if (isNew && OFFERING.equals(d.status())) {
                    log.info("Offering order to couriers orderId={} trigger={}", u.orderId(), u.status());
                    offerNext(d, now);
                } else if (!isNew && u.courierId() == null && "READY".equals(u.status())
                    && (WAITING.equals(d.status()) || NOBODY_ACCEPTED.equals(d.status()))) {
                    // READY: start (trigger READY), or a second round for an order nobody took while cooking
                    log.info("Offering order to couriers orderId={} after status={}", u.orderId(), d.status());
                    offerNext(d, now);
                }
            }
            case "CANCELLED" -> {
                closeDispatch(u.orderId(), now);
                assignments.current(u.orderId()).ifPresent(a -> {
                    a.release(Assignment.CANCELLED, now);
                    log.info("Assignment released, order cancelled orderId={} courierId={}", u.orderId(),
                        a.getCourierId());
                });
            }
            case "DELIVERED" -> {          // only from an admin override; the photo path finishes it itself
                closeDispatch(u.orderId(), now);
                assignments.current(u.orderId()).ifPresent(a -> a.finish(now));
            }
            default -> {
                // other admin overrides do not change who delivers the order
            }
        }
    }

    // ---- couriers ----

    /** The courier's open offer (0 or 1; a list so the app needs no change if that ever grows). */
    @Transactional
    public List<OfferDto> myOffers(CurrentUser user, boolean background) {
        Courier courier = courierService.ownProfile(user);
        Instant now = clock.instant();
        if (!courier.canTakeOrders()) return List.of();
        if (!background) store.recordPresence(courier.getId(), now);
        return store.openOfferFor(courier.getId(), now)
            .flatMap(o -> store.find(o.orderId()).map(d -> toDto(o, d, now)))
            .stream().toList();
    }

    @Transactional
    public AssignmentDto accept(UUID offerId, CurrentUser user) {
        Courier courier = courierService.ownProfile(user);
        if (!courier.canTakeOrders()) {
            throw ApiException.conflict("Go online (and be active) to take orders");
        }
        Offer offer = ownOffer(offerId, courier);
        Instant now = clock.instant();
        store.lock(offer.orderId());
        // Conditional update: only if still open and not run out. A late tap gets 409, never the order.
        if (!store.answer(offerId, courier.getId(), "ACCEPTED", now)) {
            throw ApiException.conflict("This offer is no longer open");
        }
        Assignment a = assign(offer.orderId(), courier, now);
        store.setStatus(offer.orderId(), ASSIGNED, now);
        log.info("Offer accepted orderId={} courierId={}", offer.orderId(), courier.getId());
        return AssignmentDto.from(a);
    }

    @Transactional
    public void decline(UUID offerId, CurrentUser user) {
        Courier courier = courierService.ownProfile(user);
        Offer offer = ownOffer(offerId, courier);
        Instant now = clock.instant();
        Dispatch d = store.lock(offer.orderId()).orElseThrow();
        if (!store.answer(offerId, courier.getId(), "DECLINED", now)) {
            throw ApiException.conflict("This offer is no longer open");
        }
        log.info("Offer declined orderId={} courierId={}", offer.orderId(), courier.getId());
        offerNext(d, now);                     // the next courier at once, not after the timeout
    }

    /**
     * A courier takes an order from the list (unchanged for the mobile app). order-service decides
     * who gets it (409 for the slower one); an open offer for the order is withdrawn.
     */
    @Transactional
    public AssignmentDto claim(UUID orderId, CurrentUser user) {
        Courier courier = courierService.ownProfile(user);
        if (!courier.canTakeOrders()) {
            throw ApiException.conflict("Go online (and be active) to take orders");
        }
        Instant now = clock.instant();
        Optional<Dispatch> dispatch = store.lock(orderId);   // empty before cooking starts: nothing to withdraw
        var current = assignments.current(orderId);
        if (current.isPresent()) {
            if (current.get().getCourierId().equals(courier.getId())) {
                return AssignmentDto.from(current.get());   // idempotent retry
            }
            throw ApiException.conflict("Another courier already took this order");
        }
        Assignment a = assign(orderId, courier, now);
        if (dispatch.isPresent()) {
            store.withdraw(orderId, now);
            store.setStatus(orderId, ASSIGNED, now);
        }
        log.info("Order claimed orderId={} courierId={}", orderId, courier.getId());
        return AssignmentDto.from(a);
    }

    /** The courier cannot deliver after all (before pickup): the order goes to the next courier. */
    @Transactional
    public void giveBack(UUID orderId, String reason, CurrentUser user) {
        Courier courier = courierService.ownProfile(user);
        Instant now = clock.instant();
        Optional<Dispatch> dispatch = store.lock(orderId);
        Assignment a = assignments.current(orderId)
            .filter(x -> x.getCourierId().equals(courier.getId()) && x.getFinishedAt() == null)
            .orElseThrow(() -> ApiException.notFound("Delivery"));
        orderClient.unassignCourier(orderId, courier.getId());   // 409 once picked up
        a.release(Assignment.GIVEN_BACK, now);
        assignments.saveAndFlush(a);           // flushed: the candidate query below must see it
        log.info("Order given back orderId={} courierId={} reasonGiven={}", orderId, courier.getId(),
            reason != null && !reason.isBlank());
        // Before cooking started there is no dispatch yet: the order is simply back in the list.
        dispatch.filter(d -> !CLOSED.equals(d.status())).ifPresent(d -> offerNext(d, now));
    }

    // ---- admin ----

    @Transactional
    public AssignmentDto reassign(UUID orderId, UUID courierId, String reason, CurrentUser admin) {
        Courier target = couriers.findById(courierId).orElseThrow(() -> ApiException.notFound("Courier"));
        if (!target.isActive()) {
            throw ApiException.conflict(target.getName() + " is deactivated");
        }
        Instant now = clock.instant();
        Optional<Dispatch> dispatch = store.lock(orderId);
        Optional<Assignment> current = assignments.lockCurrent(orderId);
        if (current.isPresent() && current.get().getCourierId().equals(courierId)) {
            throw ApiException.conflict(target.getName() + " already has this order");
        }
        OrderClient.OrderView order = orderClient.reassignCourier(orderId, courierId, admin.userId(), reason);
        current.ifPresent(a -> {
            a.release(Assignment.REASSIGNED, now);
            assignments.saveAndFlush(a);       // before the new row: one current assignment per order
        });
        Assignment a = saveAssignment(order, courierId, now);
        if (dispatch.isPresent()) {
            store.withdraw(orderId, now);
            store.setStatus(orderId, ASSIGNED, now);
        }
        log.warn("Order reassigned by admin orderId={} courierId={}", orderId, courierId);
        return AssignmentDto.from(a);
    }

    @Transactional(readOnly = true)
    public List<DispatchAlertDto> alerts() {
        return store.withStatus(NOBODY_ACCEPTED).stream()
            .map(d -> new DispatchAlertDto(d.orderId(), d.restaurantName(), d.dropoffAddress(), d.updatedAt(),
                store.offersFor(d.orderId()).size()))
            .toList();
    }

    @Transactional(readOnly = true)
    public DispatchDetailsDto details(UUID orderId) {
        Map<UUID, String> names = couriers.findAll().stream()
            .collect(Collectors.toMap(Courier::getId, Courier::getName));
        String status = store.find(orderId).map(Dispatch::status).orElse(null);
        var offers = store.offersFor(orderId).stream()
            .map(o -> new DispatchDetailsDto.OfferLine(o.courierId(), names.get(o.courierId()), o.status(),
                o.distanceKm(), o.createdAt(), o.answeredAt()))
            .toList();
        var history = assignments.findByOrderIdOrderByAssignedAtAsc(orderId).stream()
            .map(a -> new DispatchDetailsDto.CourierLine(a.getCourierId(), names.get(a.getCourierId()),
                a.getAssignedAt(), a.getReleasedAt(), a.getReleaseReason(), a.getFinishedAt()))
            .toList();
        return new DispatchDetailsDto(orderId, status, offers, history);
    }

    // ---- the expiry job (DispatchJob calls this every few seconds, on every replica) ----

    /**
     * Passes run-out offers on to the next courier. Returns how many orders were handled.
     *
     * One order per transaction, on purpose: the order is locked with SKIP LOCKED (replicas running
     * this at the same time each get different orders, nothing is done twice), and the transaction
     * ends right after its one new offer. A batch per transaction could deadlock: two replicas each
     * holding an uncommitted offer for a courier the other one also wants.
     */
    public int processDue() {
        store.endIdleShifts(clock.instant().minus(Duration.ofMinutes(20)));
        int handled = 0;
        for (int round = 0; round < JOB_BATCH; round++) {
            Boolean result = tx.execute(status -> processOneDue());
            if (result == null) {
                break;                         // nothing due
            }
            if (result) {
                handled++;
            }
        }
        return handled;
    }

    /** null: nothing due; false: someone else had just handled it; true: handled. */
    private Boolean processOneDue() {
        Instant now = clock.instant();
        List<UUID> due = store.lockDue(now, now.minus(settings.locationMaxAge()), 1);
        if (due.isEmpty()) {
            return null;
        }
        UUID orderId = due.getFirst();
        // Check again now that we hold the lock. If we had to wait for it, the row is re-checked by
        // PostgreSQL, but the NOT EXISTS (offers) part of lockDue still saw the older snapshot: another
        // replica may have just made a new offer. A new statement sees it.
        if (store.hasOpenOffer(orderId, now)) {
            return false;
        }
        if (store.expire(orderId, now) > 0) {
            log.info("Offer expired orderId={}", orderId);
        }
        offerNext(store.find(orderId).orElseThrow(), now);
        return true;
    }

    // ---- helpers ----

    /**
     * Offers the order to the nearest courier who may get it. If that courier just got another
     * order's offer (another replica, same moment), the unique index refuses the row and the next
     * one is tried. Nobody left: NOBODY_ACCEPTED, the admin alert. Caller holds the dispatch lock.
     */
    private void offerNext(Dispatch d, Instant now) {
        Instant freshSince = now.minus(settings.locationMaxAge());
        boolean raced = false;
        for (var c : store.candidates(d.orderId(), d.pickupLat(), d.pickupLng(), freshSince, CANDIDATES_PER_TRY)) {
            Offer offer = new Offer(UUID.randomUUID(), d.orderId(), c.courierId(), "PENDING",
                Math.round(c.distanceKm() * 10) / 10.0, now, now.plus(settings.offerTimeout()), null);
            if (store.insertOffer(offer)) {
                store.setStatus(d.orderId(), OFFERING, now);
                log.info("Order offered orderId={} courierId={} distanceKm={}", d.orderId(), c.courierId(),
                    offer.distanceKm());
                return;
            }
            raced = true;   // that courier just got another order's offer
        }
        if (raced) {
            // Couriers exist but were all just taken by parallel offers: not "nobody". Stay OFFERING
            // without an open offer; the expiry job picks the order up again on its next run.
            store.setStatus(d.orderId(), OFFERING, now);
            log.info("All nearby couriers busy with other offers, trying again shortly orderId={}", d.orderId());
            return;
        }
        store.setStatus(d.orderId(), NOBODY_ACCEPTED, now);
        log.warn("Nobody left to offer the order to orderId={}", d.orderId());
    }

    private void closeDispatch(UUID orderId, Instant now) {
        store.lock(orderId).ifPresent(d -> {
            store.withdraw(orderId, now);
            store.setStatus(orderId, CLOSED, now);
        });
    }

    private Offer ownOffer(UUID offerId, Courier courier) {
        return store.findOffer(offerId)
            .filter(o -> o.courierId().equals(courier.getId()))
            .orElseThrow(() -> ApiException.notFound("Offer"));   // someone else's: as if it did not exist
    }

    /** order-service first (it refuses a second courier with 409), then our copy for tracking. */
    private Assignment assign(UUID orderId, Courier courier, Instant now) {
        OrderClient.OrderView order = orderClient.assignCourier(orderId, courier.getId());
        return saveAssignment(order, courier.getId(), now);
    }

    private Assignment saveAssignment(OrderClient.OrderView order, UUID courierId, Instant now) {
        try {
            return assignments.saveAndFlush(new Assignment(order.id(), courierId, order.customerId(),
                order.restaurantId(), order.pickupLat(), order.pickupLng(), order.dropoffLat(), order.dropoffLng(),
                now));
        } catch (DataIntegrityViolationException e) {
            // the unique index on the current assignment: someone else got there in the same instant
            throw ApiException.conflict("Another courier already took this order");
        }
    }

    private static OfferDto toDto(Offer o, Dispatch d, Instant now) {
        long secondsLeft = Math.max(0, Duration.between(now, o.expiresAt()).toSeconds());
        return new OfferDto(o.id(), o.orderId(), d.restaurantName(), d.restaurantAddress(), d.pickupLat(),
            d.pickupLng(), d.dropoffAddress(), d.dropoffLat(), d.dropoffLng(), o.distanceKm(),
            d.cashToCollectMinor(), o.expiresAt(), secondsLeft);
    }
}

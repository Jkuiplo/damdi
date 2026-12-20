package kz.damdi.courier.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Callable;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.atomic.AtomicReference;
import kz.damdi.courier.api.ApiException;
import kz.damdi.courier.api.dto.OrderUpdate;
import kz.damdi.courier.api.dto.UploadUrlResponse;
import kz.damdi.courier.api.dto.VerificationResult;
import kz.damdi.courier.client.OrderClient;
import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.domain.Courier;
import kz.damdi.courier.domain.PhotoStatus;
import kz.damdi.courier.domain.Roles;
import kz.damdi.courier.repository.CourierRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.testcontainers.junit.jupiter.Container;
import org.testcontainers.junit.jupiter.Testcontainers;
import org.testcontainers.postgresql.PostgreSQLContainer;

/**
 * Offers, the cascade and the race conditions, on a real PostgreSQL (Testcontainers): the
 * guarantees come from row locks, SKIP LOCKED and partial unique indexes, which only a real
 * database can show. order-service is replaced by a small fake with its real rule
 * ("an order gets a courier only if it has none"); the clock is ours to move forward.
 * The scheduled job is off: tests call processDue() themselves, also from several threads
 * at once, which is exactly what several replicas do.
 */
@Testcontainers
@SpringBootTest(properties = {
    "DB_URL=jdbc:postgresql://replaced-by-testcontainers/x", "DB_USER=x", "DB_PASSWORD=x",
    "JWT_SECRET=test-secret-test-secret-test-secret-1234", "ORDER_SERVICE_URL=http://localhost:1",
    "S3_ENDPOINT=http://localhost:1", "S3_ACCESS_KEY=x", "S3_SECRET_KEY=x",
    "damdi.dispatch.job-enabled=false", "damdi.dispatch.trigger=PREPARING", "damdi.dispatch.offer-timeout=45s",
    "damdi.dispatch.location-max-age=2m", "logging.level.root=WARN"})
class DispatchIntegrationTest {

    @Container
    @ServiceConnection
    static PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:17-alpine");

    static final double PICKUP_LAT = 51.1600;
    static final double PICKUP_LNG = 71.4200;
    static final double KM = 0.009;   // about 1 km of latitude

    @MockitoBean
    OrderClient orderClient;
    @MockitoBean
    Clock clock;

    @Autowired
    DispatchService dispatch;
    @Autowired
    DeliveryService delivery;
    @Autowired
    CourierRepository couriers;
    @Autowired
    JdbcClient db;

    final AtomicReference<Instant> now = new AtomicReference<>(Instant.parse("2026-12-10T10:00:00Z"));
    /** The fake order-service: order -> its courier. */
    final Map<UUID, UUID> orderCourier = new ConcurrentHashMap<>();

    @BeforeEach
    void setUp() {
        for (String table : List.of("offers", "dispatches", "delivery_photos", "assignments", "courier_locations",
            "couriers")) {
            db.sql("DELETE FROM " + table).update();
        }
        when(clock.instant()).thenAnswer(inv -> now.get());
        when(orderClient.assignCourier(any(), any())).thenAnswer(inv -> {
            UUID order = inv.getArgument(0);
            UUID courier = inv.getArgument(1);
            UUID before = orderCourier.putIfAbsent(order, courier);
            if (before != null && !before.equals(courier)) {
                throw ApiException.conflict("Order already has a courier");
            }
            return view(order, courier);
        });
        when(orderClient.unassignCourier(any(), any())).thenAnswer(inv -> {
            orderCourier.remove(inv.<UUID>getArgument(0), inv.<UUID>getArgument(1));
            return view(inv.getArgument(0), null);
        });
        when(orderClient.reassignCourier(any(), any(), any(), any())).thenAnswer(inv -> {
            orderCourier.put(inv.getArgument(0), inv.getArgument(1));
            return view(inv.getArgument(0), inv.getArgument(1));
        });
    }

    @Test
    void concurrentPhotoRequestsAndLateVerificationOnlyAllowOneDelivery() throws Exception {
        Courier courier = courierAt("Photo", 0.3);
        UUID id = UUID.randomUUID();
        dispatch.claim(id, user(courier));
        when(orderClient.get(id)).thenReturn(new OrderClient.OrderView(id, UUID.randomUUID(), UUID.randomUUID(),
            courier.getId(), "PICKED_UP", PICKUP_LAT, PICKUP_LNG, 51.15, 71.43));

        Callable<UploadUrlResponse> send = () -> delivery.requestUploadUrl(id, "image/jpeg", user(courier));
        List<Object> results = inParallel(send, send);
        assertThat(results).filteredOn(UploadUrlResponse.class::isInstance).hasSize(1);
        assertThat(results).filteredOn(ApiException.class::isInstance).hasSize(1);
        String first = pendingPhoto(id);
        later(Duration.ofSeconds(91));
        delivery.expireUploads();
        send.call();
        String second = pendingPhoto(id);
        assertThat(second).isNotEqualTo(first);
        assertThat(delivery.applyVerification(new VerificationResult(first, true, 0.9, "late", null)).status())
            .isEqualTo(PhotoStatus.REJECTED);
        org.mockito.Mockito.verify(orderClient, org.mockito.Mockito.never()).markDelivered(id);

        VerificationResult ok = new VerificationResult(second, true, 0.9, "ok", null);
        assertThat(delivery.applyVerification(ok).status()).isEqualTo(PhotoStatus.VERIFIED);
        delivery.applyVerification(ok);
        org.mockito.Mockito.verify(orderClient).markDelivered(id);
    }

    private String pendingPhoto(UUID order) {
        return db.sql("SELECT object_key FROM delivery_photos WHERE order_id = ? AND status = 'PENDING'")
            .param(order).query(String.class).single();
    }

    // ---- the cascade ----

    @Test
    void offersGoNearestFirstThenToTheNextOnDeclineOrTimeoutUntilNobodyIsLeft() {
        Courier near = courierAt("Near", 0.5);
        Courier mid = courierAt("Mid", 1.0);
        Courier far = courierAt("Far", 2.0);
        UUID order = UUID.randomUUID();

        dispatch.orderUpdated(update(order, "PREPARING"));            // cooking started: offers begin
        assertThat(openOfferOf(order)).isEqualTo(near.getId());

        dispatch.decline(offerIdOf(order), user(near));                // "no" -> the next one at once
        assertThat(openOfferOf(order)).isEqualTo(mid.getId());

        dispatch.processDue();                                         // not run out yet: nothing happens
        assertThat(openOfferOf(order)).isEqualTo(mid.getId());

        later(Duration.ofSeconds(46));
        dispatch.processDue();                                         // ran out -> the next one
        assertThat(openOfferOf(order)).isEqualTo(far.getId());

        later(Duration.ofSeconds(46));
        dispatch.processDue();
        assertThat(statusOf(order)).isEqualTo(DispatchService.NOBODY_ACCEPTED);
        assertThat(dispatch.alerts()).extracting(a -> a.orderId()).containsExactly(order);
        assertThat(offerStatuses(order)).containsExactly("DECLINED", "EXPIRED", "EXPIRED");

        // ready: one more round, but only for couriers who did not already say no
        dispatch.orderUpdated(update(order, "READY"));
        assertThat(statusOf(order)).isEqualTo(DispatchService.NOBODY_ACCEPTED);
        Courier newcomer = courierAt("Newcomer", 3.0);
        dispatch.orderUpdated(update(order, "READY"));
        assertThat(openOfferOf(order)).isEqualTo(newcomer.getId());
    }

    @Test
    void onlyOnlineCouriersWithAFreshPositionAndNoDeliveryGetOffers() {
        Courier offline = courierAt("Offline", 0.1);
        offline.setAvailable(false);
        couriers.save(offline);
        Courier stale = courierAt("Stale", 0.2);
        db.sql("UPDATE courier_locations SET updated_at = ? WHERE courier_id = ?")
            .params(java.sql.Timestamp.from(now.get().minus(Duration.ofMinutes(5))), stale.getId()).update();
        Courier busy = courierAt("Busy", 0.3);
        UUID busyOrder = UUID.randomUUID();
        dispatch.claim(busyOrder, user(busy));                         // has an active delivery
        Courier free = courierAt("Free", 4.0);

        UUID order = UUID.randomUUID();
        dispatch.orderUpdated(update(order, "PREPARING"));
        assertThat(openOfferOf(order)).isEqualTo(free.getId());

        // once delivered, the busy courier is free again
        db.sql("UPDATE assignments SET finished_at = now() WHERE order_id = ?").param(busyOrder).update();
        dispatch.decline(offerIdOf(order), user(free));
        assertThat(openOfferOf(order)).isEqualTo(busy.getId());
    }

    @Test
    void acceptingGivesTheCourierTheOrder() {
        Courier near = courierAt("Near", 0.5);
        UUID order = UUID.randomUUID();
        dispatch.orderUpdated(update(order, "PREPARING"));

        assertThat(dispatch.myOffers(user(near), false)).singleElement()
            .satisfies(o -> assertThat(o.secondsLeft()).isEqualTo(45));
        var assignment = dispatch.accept(offerIdOf(order), user(near));

        assertThat(assignment.courierId()).isEqualTo(near.getId());
        assertThat(orderCourier).containsEntry(order, near.getId());
        assertThat(statusOf(order)).isEqualTo(DispatchService.ASSIGNED);
        assertThat(dispatch.myOffers(user(near), false)).isEmpty();
    }

    @Test
    void aLateAcceptIsRefusedAndSomeoneElsesOfferIsNotFound() {
        Courier near = courierAt("Near", 0.5);
        Courier other = courierAt("Other", 1.0);
        UUID order = UUID.randomUUID();
        dispatch.orderUpdated(update(order, "PREPARING"));
        UUID offer = offerIdOf(order);

        assertThatThrownBy(() -> dispatch.accept(offer, user(other))).hasMessageContaining("not found");
        later(Duration.ofSeconds(45));                                 // exactly at the deadline: too late
        assertThatThrownBy(() -> dispatch.accept(offer, user(near))).hasMessageContaining("no longer open");
        assertThat(orderCourier).doesNotContainKey(order);
    }

    @Test
    void aCourierWhoGivesTheOrderBackIsNotAskedAgain() {
        Courier near = courierAt("Near", 0.5);
        Courier next = courierAt("Next", 1.0);
        UUID order = UUID.randomUUID();
        dispatch.orderUpdated(update(order, "PREPARING"));
        dispatch.accept(offerIdOf(order), user(near));

        dispatch.giveBack(order, "Flat tyre", user(near));

        assertThat(orderCourier).doesNotContainKey(order);
        assertThat(openOfferOf(order)).isEqualTo(next.getId());
        dispatch.decline(offerIdOf(order), user(next));
        assertThat(statusOf(order)).isEqualTo(DispatchService.NOBODY_ACCEPTED);   // not back to "Near"
    }

    @Test
    void adminReassignReplacesTheCourierAndWithdrawsTheOpenOffer() {
        Courier near = courierAt("Near", 0.5);
        Courier mid = courierAt("Mid", 1.0);
        Courier chosen = courierAt("Chosen", 5.0);
        UUID order = UUID.randomUUID();
        dispatch.orderUpdated(update(order, "PREPARING"));
        dispatch.accept(offerIdOf(order), user(near));
        dispatch.giveBack(order, null, user(near));                    // offered to Mid now

        dispatch.reassign(order, chosen.getId(), "VIP order", admin());

        assertThat(orderCourier).containsEntry(order, chosen.getId());
        assertThat(offerStatuses(order)).containsExactly("ACCEPTED", "WITHDRAWN");
        assertThat(dispatch.details(order).couriers()).extracting(c -> c.courierName() + ":" + c.releaseReason())
            .containsExactly("Near:GIVEN_BACK", "Chosen:null");
        assertThat(dispatch.myOffers(user(mid), false)).isEmpty();
    }

    @Test
    void cancellingWithdrawsOffersAndReleasesTheCourier() {
        Courier near = courierAt("Near", 0.5);
        UUID order = UUID.randomUUID();
        dispatch.orderUpdated(update(order, "PREPARING"));
        dispatch.accept(offerIdOf(order), user(near));

        dispatch.orderUpdated(update(order, "CANCELLED"));
        dispatch.orderUpdated(update(order, "CANCELLED"));             // sent twice: no harm

        assertThat(statusOf(order)).isEqualTo(DispatchService.CLOSED);
        assertThat(dispatch.details(order).couriers()).singleElement()
            .satisfies(c -> assertThat(c.releaseReason()).isEqualTo("CANCELLED"));
        UUID another = UUID.randomUUID();                              // and the courier is free again
        dispatch.orderUpdated(update(another, "PREPARING"));
        assertThat(openOfferOf(another)).isEqualTo(near.getId());
    }

    // ---- races ----

    @Test
    void replicasRunningTheJobAtTheSameTimeNeverHandleAnOrderTwice() throws Exception {
        List<UUID> orders = new ArrayList<>();
        for (int i = 0; i < 6; i++) {
            courierAt("C" + i, 0.2 + i * 0.1);
            courierAt("D" + i, 3 + i * 0.1);
            UUID order = UUID.randomUUID();
            orders.add(order);
            dispatch.orderUpdated(update(order, "PREPARING"));
        }
        later(Duration.ofSeconds(46));                                 // all six offers run out

        List<Object> handled = inParallel(dispatch::processDue, dispatch::processDue, dispatch::processDue);

        assertThat(handled).allSatisfy(r -> assertThat(r).isInstanceOf(Integer.class));
        // all six handled, none twice: per order exactly one offer expired and exactly one new one made
        assertThat(handled.stream().mapToInt(r -> (Integer) r).sum()).isEqualTo(6);
        for (UUID order : orders) {
            assertThat(offerStatuses(order)).containsExactlyInAnyOrder("EXPIRED", "PENDING");
        }
        assertThat(db.sql("SELECT count(*) FROM offers WHERE status = 'PENDING' GROUP BY courier_id HAVING count(*) > 1")
            .query(Long.class).list()).isEmpty();                     // no courier got two offers
    }

    @Test
    void anOfferAcceptedWhileSomeoneTakesTheOrderFromTheListHasOneWinner() throws Exception {
        Courier offered = courierAt("Offered", 0.5);
        Courier fromList = courierAt("FromList", 1.0);
        UUID order = UUID.randomUUID();
        dispatch.orderUpdated(update(order, "PREPARING"));
        UUID offer = offerIdOf(order);

        List<Object> results = inParallel(
            () -> dispatch.accept(offer, user(offered)),
            () -> dispatch.claim(order, user(fromList)));

        assertThat(results).filteredOn(r -> r instanceof ApiException).hasSize(1);
        assertThat(currentCouriers(order)).hasSize(1).containsExactly(orderCourier.get(order));
        assertThat(statusOf(order)).isEqualTo(DispatchService.ASSIGNED);
    }

    @Test
    void evenIfOrderServiceSaidYesTwiceTheDatabaseKeepsOneCourier() throws Exception {
        // a broken or racing order-service that accepts everyone: our unique index is the last guard
        doAnswer(inv -> view(inv.getArgument(0), inv.getArgument(1))).when(orderClient).assignCourier(any(), any());
        Courier a = courierAt("A", 0.5);
        Courier b = courierAt("B", 0.6);
        UUID order = UUID.randomUUID();

        List<Object> results = inParallel(() -> dispatch.claim(order, user(a)), () -> dispatch.claim(order, user(b)));

        assertThat(results).filteredOn(r -> r instanceof ApiException).hasSize(1);
        assertThat(currentCouriers(order)).hasSize(1);
    }

    @Test
    void freshlyFreedCourierGetsWaitingOrderWithoutRepeatingDeclines() {
        Courier busy = courierAt("Busy", 0.3);
        Courier other = courierAt("Other", 0.4);
        UUID first = UUID.randomUUID();
        UUID next = UUID.randomUUID();
        dispatch.claim(first, user(busy));
        dispatch.orderUpdated(update(next, "READY"));
        dispatch.decline(offerIdOf(next), user(other));
        assertThat(dispatch.processDue()).isZero();
        db.sql("UPDATE assignments SET finished_at = now() WHERE order_id = ?").param(first).update();
        assertThat(dispatch.processDue()).isOne();
        assertThat(openOfferOf(next)).isEqualTo(busy.getId());
        assertThat(dispatch.alerts()).isEmpty();
    }

    @Test
    void presenceExpiresOnlyForIdleCouriers() {
        Courier idle = courierAt("Idle", 0.5);
        Courier busy = courierAt("Busy", 0.3);
        Courier watching = courierAt("Watching", 0.8);
        dispatch.claim(UUID.randomUUID(), user(busy));
        later(Duration.ofMinutes(18));
        dispatch.myOffers(user(watching), false);
        dispatch.myOffers(user(idle), true);
        later(Duration.ofMinutes(3));
        dispatch.processDue();
        assertThat(couriers.findById(idle.getId()).orElseThrow().isAvailable()).isFalse();
        assertThat(couriers.findById(busy.getId()).orElseThrow().isAvailable()).isTrue();
        assertThat(couriers.findById(watching.getId()).orElseThrow().isAvailable()).isTrue();
    }

    // ---- helpers ----

    private Courier courierAt(String name, double kmNorth) {
        Courier c = new Courier(UUID.randomUUID(), name, null, "BICYCLE", now.get());
        c.setAvailable(true);
        couriers.save(c);
        db.sql("INSERT INTO courier_locations (courier_id, lat, lng, updated_at) VALUES (?, ?, ?, ?)")
            .params(c.getId(), PICKUP_LAT + kmNorth * KM, PICKUP_LNG, java.sql.Timestamp.from(now.get())).update();
        return c;
    }

    private void later(Duration d) {
        now.updateAndGet(t -> t.plus(d));
        // positions stay fresh, as if the courier apps kept sending them
        db.sql("UPDATE courier_locations SET updated_at = ? WHERE updated_at >= ?")
            .params(java.sql.Timestamp.from(now.get()), java.sql.Timestamp.from(now.get().minus(Duration.ofMinutes(1))))
            .update();
    }

    private static OrderUpdate update(UUID order, String status) {
        return new OrderUpdate(order, status, null, UUID.randomUUID(), UUID.randomUUID(), "Tandyr & Co",
            "Kenesary 1", PICKUP_LAT, PICKUP_LNG, "Turan 5", 51.15, 71.43, 150000);
    }

    private static OrderClient.OrderView view(UUID order, UUID courier) {
        return new OrderClient.OrderView(order, UUID.randomUUID(), UUID.randomUUID(), courier, "PREPARING",
            PICKUP_LAT, PICKUP_LNG, 51.15, 71.43);
    }

    private static CurrentUser user(Courier c) {
        return new CurrentUser(c.getUserId().toString(), Roles.COURIER, null, c.getId());
    }

    private static CurrentUser admin() {
        return new CurrentUser(UUID.randomUUID().toString(), Roles.ADMIN, null, null);
    }

    private UUID openOfferOf(UUID order) {
        return db.sql("SELECT courier_id FROM offers WHERE order_id = ? AND status = 'PENDING'").param(order)
            .query(UUID.class).single();
    }

    private UUID offerIdOf(UUID order) {
        return db.sql("SELECT id FROM offers WHERE order_id = ? AND status = 'PENDING'").param(order)
            .query(UUID.class).single();
    }

    private String statusOf(UUID order) {
        return db.sql("SELECT status FROM dispatches WHERE order_id = ?").param(order).query(String.class).single();
    }

    private List<String> offerStatuses(UUID order) {
        return db.sql("SELECT status FROM offers WHERE order_id = ? ORDER BY created_at, answered_at NULLS LAST")
            .param(order).query(String.class).list();
    }

    private List<UUID> currentCouriers(UUID order) {
        return db.sql("SELECT courier_id FROM assignments WHERE order_id = ? AND released_at IS NULL").param(order)
            .query(UUID.class).list();
    }

    /** Starts all tasks at the same instant; returns each one's result or the exception it threw. */
    @SafeVarargs
    private static List<Object> inParallel(Callable<?>... tasks) throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(tasks.length);
        try {
            CountDownLatch start = new CountDownLatch(1);
            List<Future<Object>> futures = new ArrayList<>();
            for (Callable<?> task : tasks) {
                futures.add(pool.submit(() -> {
                    start.await();
                    try {
                        return task.call();
                    } catch (Exception e) {
                        return e;
                    }
                }));
            }
            start.countDown();
            List<Object> results = new ArrayList<>();
            for (Future<Object> f : futures) {
                results.add(f.get());
            }
            return results;
        } finally {
            pool.shutdown();
        }
    }
}

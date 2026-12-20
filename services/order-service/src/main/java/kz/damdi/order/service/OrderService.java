package kz.damdi.order.service;

import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.dto.CreateOrderRequest;
import kz.damdi.order.api.dto.OrderDto;
import kz.damdi.order.api.dto.PageDto;
import kz.damdi.order.api.dto.QuoteDto;
import kz.damdi.order.api.dto.QuoteRequest;
import kz.damdi.order.audit.AuditAction;
import kz.damdi.order.audit.AuditService;
import kz.damdi.order.client.CourierClient;
import kz.damdi.order.client.RestaurantClient;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.config.DamdiProperties;
import kz.damdi.order.domain.Geo;
import kz.damdi.order.domain.Order;
import kz.damdi.order.domain.OrderItem;
import kz.damdi.order.domain.OrderStatus;
import kz.damdi.order.domain.PaymentMethod;
import kz.damdi.order.domain.PaymentStatus;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.domain.User;
import kz.damdi.order.repository.OrderRepository;
import kz.damdi.order.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import tools.jackson.databind.json.JsonMapper;

/**
 * Order use cases. Methods return DTOs (built inside the transaction), so lazy
 * collections are loaded while the database session is still open.
 */
@Service
public class OrderService {

    private static final Logger log = LoggerFactory.getLogger(OrderService.class);

    /** Statuses in which a courier may claim an unassigned order. */
    static final Set<OrderStatus> CLAIMABLE = EnumSet.of(OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY);
    private static final Set<OrderStatus> ACTIVE = EnumSet.complementOf(EnumSet.of(OrderStatus.DELIVERED, OrderStatus.CANCELLED));
    private static final int HISTORY_LIMIT = 50;

    private final OrderRepository orders;
    private final RestaurantClient restaurantClient;
    private final UserRepository users;
    private final CourierClient courierClient;
    private final DamdiProperties props;
    private final AuditService audit;
    private final Clock clock;

    public OrderService(OrderRepository orders, RestaurantClient restaurantClient, UserRepository users,
                        CourierClient courierClient, AuditService audit, DamdiProperties props, Clock clock) {
        this.courierClient = courierClient;
        this.orders = orders;
        this.restaurantClient = restaurantClient;
        this.users = users;
        this.audit = audit;
        this.props = props;
        this.clock = clock;
    }

/** "Tandyr & Co is closed now. It opens at 10:00." (the day too, when it is not today) */
    String closedMessage(String restaurant, Instant opensAt) {
        if (opensAt == null) {                            // paused by the owner: no time to promise
            return restaurant + " is not taking orders right now. Please try again later.";
        }
        ZoneId zone = ZoneId.of(props.analytics().timezone());
        ZonedDateTime opens = opensAt.atZone(zone);
        boolean today = opens.toLocalDate().equals(now().atZone(zone).toLocalDate());
        String time = opens.toLocalTime().format(DateTimeFormatter.ofPattern("HH:mm"));
        String day = opens.getDayOfWeek().getDisplayName(TextStyle.FULL, Locale.ENGLISH);
        return restaurant + " is closed now. It opens " + (today ? "at " + time : "on " + day + " at " + time) + ".";
    }

        // ---- customer ----

    /** What the order would cost now. Same checks and numbers as {@link #create}, nothing is saved. */
    public QuoteDto quote(QuoteRequest req) {
        Priced p = price(req.restaurantId(), req.items(), req.dropoffLat(), req.dropoffLng());
        long items = p.lines.stream().mapToLong(OrderItem::lineTotalMinor).sum();
        long fee = props.orders().deliveryFeeMinor();
        return new QuoteDto(items, fee, items + fee, Math.round(p.km * 10) / 10.0);
    }

    @Transactional
    public OrderDto create(CurrentUser customer, CreateOrderRequest req) {
        return create(customer, req, null);
    }

    private static String fingerprint(CreateOrderRequest req) {
        try {
            byte[] bytes = JsonMapper.shared().writeValueAsBytes(req);
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException ex) {
            throw new IllegalStateException(ex);
        }
    }

    @Transactional
    public OrderDto create(CurrentUser customer, CreateOrderRequest req, UUID checkoutId) {
        String hash = null;
        if (checkoutId != null) {
            hash = fingerprint(req);
            users.lockCheckout(customer.userId());
            var previous = orders.findByCustomerIdAndCheckoutId(customer.userId(), checkoutId);
            if (previous.isPresent()) {
                if (!hash.equals(previous.get().getCheckoutHash())) {
                    throw ApiException.conflict("This checkout was already submitted. Check your orders.");
                }
                return OrderDto.from(previous.get());
            }
        }
        // The structured address wins; the one-line address is built from it, so every
        // existing reader of dropoffAddress (courier app, staff, admin) keeps working.
        var address = req.address() == null ? null : req.address().toDomain();
        String oneLine = address != null ? address.oneLine() : req.dropoffAddress();
        if (oneLine == null || oneLine.isBlank()) {
            throw ApiException.badRequest("A delivery address is required");
        }
        Priced p = price(req.restaurantId(), req.items(), req.dropoffLat(), req.dropoffLng());
        var menu = p.menu;

        String phone = req.contactPhone() != null && !req.contactPhone().isBlank()
            ? req.contactPhone().trim()
            : users.findById(customer.userId()).map(User::getPhone).orElse(null);
        PaymentMethod payment = req.paymentMethod() == null ? PaymentMethod.CASH : req.paymentMethod();

        Order order = Order.create(customer.userId(),
            new Order.Pickup(menu.restaurantId(), menu.restaurantName(), menu.address(), menu.lat(), menu.lng(),
                menu.avgPrepMinutes()),
            new Order.Dropoff(oneLine.trim(), req.dropoffLat(), req.dropoffLng(), req.comment()),
            new Order.Checkout(address, phone, payment),
            p.lines, props.orders().deliveryFeeMinor(), customer.toActor(), now());
        // The customer confirmed a total; never charge a different one (a price changed meanwhile).
        if (req.expectedTotalMinor() != null && req.expectedTotalMinor() != order.getTotalMinor()) {
            throw ApiException.conflict("The total has changed since you checked it. Please review your order.");
        }
        order.identifyCheckout(checkoutId, hash);
        orders.save(order);
        log.info("Order created orderId={} restaurantId={} totalMinor={} payment={}", order.getId(),
            order.getRestaurantId(), order.getTotalMinor(), payment);
        return OrderDto.from(order);
    }

    private record Priced(RestaurantClient.LookupResponse menu, List<OrderItem> lines, double km) {
    }

    /** Server prices for the cart, after the restaurant, distance and availability checks. */
    private Priced price(UUID restaurantId, List<CreateOrderRequest.Line> items, double lat, double lng) {
        // Merge duplicate lines ("2x plov" sent as two lines of 1).
        Map<UUID, Integer> quantities = items.stream().collect(Collectors.toMap(
            CreateOrderRequest.Line::menuItemId, CreateOrderRequest.Line::quantity, Integer::sum));

        RestaurantClient.LookupResponse menu = restaurantClient.lookup(restaurantId, List.copyOf(quantities.keySet()));
        if (!menu.active()) {
            throw ApiException.badRequest("This restaurant is not accepting orders right now");
        }
        if (Boolean.FALSE.equals(menu.openNow())) {      // null: restaurant-service before phase 2
            throw ApiException.badRequest(closedMessage(menu.restaurantName(), menu.opensAt()));
        }
        double km = Geo.distanceKm(menu.lat(), menu.lng(), lat, lng);
        if (km > props.orders().maxDeliveryKm()) {
            throw ApiException.badRequest(String.format(Locale.ROOT,
                "The address is too far from %s: %.1f km, the limit is %.0f km", menu.restaurantName(), km,
                props.orders().maxDeliveryKm()));
        }
        Map<UUID, RestaurantClient.LookupResponse.Item> byId = menu.items().stream()
            .collect(Collectors.toMap(RestaurantClient.LookupResponse.Item::id, Function.identity()));

        List<OrderItem> lines = new ArrayList<>();
        for (var entry : quantities.entrySet()) {
            var item = byId.get(entry.getKey());
            if (item == null) {
                // deleted from the menu while it sat in the cart
                throw ApiException.badRequest("An item in your cart is no longer on the menu of " + menu.restaurantName()
                    + ". Please remove it and try again.");
            }
            if (!item.available()) {
                throw ApiException.conflict(item.name() + " is sold out");
            }
            lines.add(new OrderItem(item.id(), item.name(), item.priceMinor(), entry.getValue()));
        }
        return new Priced(menu, lines, km);
    }

    @Transactional(readOnly = true)
    public List<OrderDto> myOrders(CurrentUser customer) {
        return toDtos(orders.findByCustomerIdOrderByCreatedAtDesc(customer.userId(), PageRequest.of(0, HISTORY_LIMIT)));
    }

    // ---- any role, with checks ----

    @Transactional(readOnly = true)
    public OrderDto get(UUID id, CurrentUser user) {
        Order order = find(id);
        if (!OrderAccess.canView(user, order)) {
            throw ApiException.notFound("Order"); // 404, not 403: do not reveal that the order exists
        }
        return view(order, user);
    }

    /** Normal status change; the rules live in OrderTransitions. */
    @Transactional
    public OrderDto transition(UUID id, OrderStatus to, String reason, CurrentUser user) {
        Order order = find(id);
        if (!OrderAccess.canView(user, order)) {
            throw ApiException.notFound("Order");
        }
        OrderStatus from = order.getStatus();
        order.transition(to, user.toActor(), reason, now());
        log.info("Order status changed orderId={} from={} to={} byRole={}", id, from, to, user.role());
        if (to == OrderStatus.CANCELLED) {   // the normal steps are in the order history only
            audit.record(user, AuditAction.ORDER_CANCELLED, AuditService.ORDER, id, statusDetails(from, to, reason));
        }
        if (DISPATCH_STATUSES.contains(to)) {
            tellCourierService(order);
        }
        return view(order, user);
    }

    // ---- restaurant ----

    @Transactional(readOnly = true)
    public List<OrderDto> restaurantOrders(UUID restaurantId, boolean activeOnly, CurrentUser user) {
        if (!user.is(Roles.ADMIN) && !restaurantId.equals(user.restaurantId())) {
            throw ApiException.forbidden("You can only see your own restaurant's orders");
        }
        List<Order> list = activeOnly
            ? orders.findByRestaurantIdAndStatusInOrderByCreatedAtAsc(restaurantId, ACTIVE)
            : orders.findByRestaurantIdOrderByCreatedAtDesc(restaurantId, PageRequest.of(0, HISTORY_LIMIT));
        return list.stream().map(o -> view(o, user)).toList();
    }

    // ---- courier ----

    @Transactional(readOnly = true)
    public List<OrderDto> availableForCouriers() {
        // not claimed yet: no apartment details or phone until a courier takes the order
        return orders.findByCourierIdIsNullAndStatusInOrderByCreatedAtAsc(CLAIMABLE).stream()
            .map(o -> OrderDto.from(o).withoutAddress(false)).toList();
    }

    @Transactional(readOnly = true)
    public List<OrderDto> courierOrders(CurrentUser courier, boolean activeOnly) {
        if (courier.courierId() == null) {
            throw ApiException.forbidden("No courier profile linked to this account");
        }
        List<Order> list = activeOnly
            ? orders.findByCourierIdAndStatusInOrderByCreatedAtAsc(courier.courierId(), ACTIVE)
            : orders.findByCourierIdOrderByCreatedAtDesc(courier.courierId(), PageRequest.of(0, HISTORY_LIMIT));
        return list.stream().map(o -> view(o, courier)).toList();
    }

    /** Called by courier-service when a courier claims an order. */
    @Transactional
    public OrderDto assignCourier(UUID id, UUID courierId) {
        Order order = find(id);
        order.assignCourier(courierId, now());
        log.info("Courier assigned orderId={} courierId={}", id, courierId);
        return OrderDto.from(order);
    }

    /** Called by courier-service when the courier gives the order back before pickup. */
    @Transactional
    public OrderDto unassignCourier(UUID id, UUID courierId) {
        Order order = find(id);
        order.unassignCourier(courierId, now());
        log.info("Courier gave the order back orderId={} courierId={}", id, courierId);
        return OrderDto.from(order);
    }

    /** Called by courier-service when an admin hands the order to another courier. Audited here. */
    @Transactional
    public OrderDto reassignCourier(UUID id, UUID courierId, UUID adminUserId, String reason) {
        Order order = find(id);
        UUID previous = order.getCourierId();
        order.reassignCourier(courierId, now());
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("fromCourier", previous == null ? "none" : previous.toString());
        details.put("toCourier", courierId.toString());
        if (reason != null && !reason.isBlank()) {
            details.put("reason", reason);
        }
        audit.record(new CurrentUser(adminUserId.toString(), Roles.ADMIN, null, null),
            AuditAction.ORDER_COURIER_REASSIGNED, AuditService.ORDER, id, details);
        log.warn("Courier reassigned by admin orderId={} from={} to={}", id, previous, courierId);
        return OrderDto.from(order);
    }

    // ---- admin ----

    @Transactional(readOnly = true)
    public PageDto<OrderDto> adminSearch(OrderStatus status, UUID restaurantId, int page, int size) {
        Specification<Order> spec = Specification.unrestricted();
        if (status != null) {
            spec = spec.and(OrderRepository.hasStatus(status));
        }
        if (restaurantId != null) {
            spec = spec.and(OrderRepository.hasRestaurant(restaurantId));
        }
        var pageable = PageRequest.of(page, Math.min(size, 100), Sort.by(Sort.Direction.DESC, "createdAt"));
        return PageDto.from(orders.findAll(spec, pageable), OrderDto::from);
    }

    @Transactional
    public OrderDto force(UUID id, OrderStatus to, String reason, CurrentUser admin) {
        Order order = find(id);
        OrderStatus from = order.getStatus();
        order.force(to, admin.toActor(), reason, now());
        // WARN: not an error, but an override worth noticing in the logs.
        log.warn("Order status forced by admin orderId={} from={} to={}", id, from, to);
        audit.record(admin, AuditAction.ORDER_FORCE_STATUS, AuditService.ORDER, id, statusDetails(from, to, reason));
        tellCourierService(order);   // any forced status may start or stop offering it to couriers
        return OrderDto.from(order);
    }

    private static Map<String, Object> statusDetails(OrderStatus from, OrderStatus to, String reason) {
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("from", from);
        details.put("to", to);
        if (reason != null && !reason.isBlank()) {
            details.put("reason", reason);
        }
        return details;
    }

    /** Status changes courier-service hears about: when to start offering an order, and when to stop. */
    private static final Set<OrderStatus> DISPATCH_STATUSES =
        EnumSet.of(OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.CANCELLED);

    /** After our commit (never for a change that rolled back), best effort; see CourierClient#orderUpdated. */
    private void tellCourierService(Order o) {
        long cash = o.paymentStatus() == PaymentStatus.PAY_ON_DELIVERY ? o.getTotalMinor() : 0;
        var update = new CourierClient.OrderUpdate(o.getId(), o.getStatus().name(), o.getCourierId(),
            o.getRestaurantId(), o.getCustomerId(), o.getRestaurantName(), o.getRestaurantAddress(),
            o.getPickupLat(), o.getPickupLng(), o.getDropoffAddress(), o.getDropoffLat(), o.getDropoffLng(), cash);
        if (TransactionSynchronizationManager.isSynchronizationActive()) {
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    courierClient.orderUpdated(update);
                }
            });
        } else {
            courierClient.orderUpdated(update);   // no transaction (unit tests)
        }
    }

    // ---- helpers ----

    private Order find(UUID id) {
        return orders.findById(id).orElseThrow(() -> ApiException.notFound("Order"));
    }

    /** The order as this user may see it: money hidden from staff, contact details only where needed. */
    static OrderDto view(Order order, CurrentUser user) {
        OrderDto dto = OrderDto.forViewer(order, user.role());
        if (OrderAccess.canSeeContact(user, order)) return dto;
        boolean kitchen = Roles.RESTAURANT_STAFF.equals(user.role())
            && order.getRestaurantId().equals(user.restaurantId())
            && EnumSet.of(OrderStatus.CREATED, OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY)
                .contains(order.getStatus());
        return dto.withoutAddress(kitchen);
    }

    private static List<OrderDto> toDtos(List<Order> list) {
        return list.stream().map(OrderDto::from).toList();
    }

    private Instant now() {
        return clock.instant();
    }
}

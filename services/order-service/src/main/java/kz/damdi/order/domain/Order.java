package kz.damdi.order.domain;

import jakarta.persistence.CascadeType;
import jakarta.persistence.Column;
import jakarta.persistence.Embedded;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.OneToMany;
import jakarta.persistence.OrderBy;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Optional;
import java.util.UUID;

/**
 * An order and everything that belongs to it (items, status history).
 * The status only changes through {@link #transition} and {@link #force}, which
 * also write the history row, so the audit trail can never be skipped.
 */
@Entity
@Table(name = "orders")
public class Order {

    @Id
    private UUID id;
    @Column(name = "checkout_id", updatable = false)
    private UUID checkoutId;
    @Column(name = "checkout_hash", updatable = false)
    private String checkoutHash;
    @Column(name = "customer_id", updatable = false)
    private UUID customerId;
    @Column(name = "restaurant_id", updatable = false)
    private UUID restaurantId;
    @Column(name = "restaurant_name")
    private String restaurantName;
    @Column(name = "restaurant_address")
    private String restaurantAddress;
    @Column(name = "pickup_lat")
    private double pickupLat;
    @Column(name = "pickup_lng")
    private double pickupLng;
    @Column(name = "dropoff_address")
    private String dropoffAddress;
    @Column(name = "dropoff_lat")
    private double dropoffLat;
    @Column(name = "dropoff_lng")
    private double dropoffLng;
    private String comment;
    /** Null for orders placed before phase 4 (or by clients that send only the one-line address). */
    @Embedded
    private DeliveryAddress address;
    @Column(name = "contact_phone")
    private String contactPhone;
    @Enumerated(EnumType.STRING)
    @Column(name = "payment_method")
    private PaymentMethod paymentMethod = PaymentMethod.CASH;
    @Column(name = "courier_id")
    private UUID courierId;
    @Enumerated(EnumType.STRING)
    private OrderStatus status;
    @Column(name = "items_total_minor")
    private long itemsTotalMinor;
    @Column(name = "delivery_fee_minor")
    private long deliveryFeeMinor;
    @Column(name = "courier_earnings_minor")
    private Long courierEarningsMinor;
    @Column(name = "total_minor")
    private long totalMinor;
    @Column(name = "prep_minutes")
    private int prepMinutes;
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;
    @Column(name = "updated_at")
    private Instant updatedAt;
    /** Optimistic lock: two people changing the same order at once -> one gets HTTP 409. */
    @Version
    private long version;

    @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    @JoinColumn(name = "order_id", nullable = false)
    private List<OrderItem> items = new ArrayList<>();

    @OneToMany(cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    @JoinColumn(name = "order_id", nullable = false)
    @OrderBy("changedAt ASC")
    private List<OrderStatusChange> history = new ArrayList<>();

    protected Order() {
    }

    /** Snapshot of where the food comes from, copied from restaurant-service at order time. */
    public record Pickup(UUID restaurantId, String name, String address, double lat, double lng, int prepMinutes) {
    }

    /** Where the food goes. */
    public record Dropoff(String address, double lat, double lng, String comment) {
    }

    /** Checkout details: structured address and phone (both optional) and how the customer pays. */
    public record Checkout(DeliveryAddress address, String contactPhone, PaymentMethod paymentMethod) {
        public static final Checkout CASH_ONLY = new Checkout(null, null, PaymentMethod.CASH);
    }

    public static Order create(UUID customerId, Pickup pickup, Dropoff dropoff, List<OrderItem> items,
                               long deliveryFeeMinor, Actor actor, Instant now) {
        return create(customerId, pickup, dropoff, Checkout.CASH_ONLY, items, deliveryFeeMinor, actor, now);
    }

    public static Order create(UUID customerId, Pickup pickup, Dropoff dropoff, Checkout checkout,
                               List<OrderItem> items, long deliveryFeeMinor, Actor actor, Instant now) {
        if (items.isEmpty()) {
            throw new IllegalArgumentException("An order needs at least one item");
        }
        Order o = new Order();
        o.id = UUID.randomUUID();
        o.customerId = customerId;
        o.restaurantId = pickup.restaurantId();
        o.restaurantName = pickup.name();
        o.restaurantAddress = pickup.address();
        o.pickupLat = pickup.lat();
        o.pickupLng = pickup.lng();
        o.prepMinutes = pickup.prepMinutes();
        o.dropoffAddress = dropoff.address();
        o.dropoffLat = dropoff.lat();
        o.dropoffLng = dropoff.lng();
        o.comment = dropoff.comment();
        o.address = checkout.address();
        o.contactPhone = checkout.contactPhone();
        o.paymentMethod = checkout.paymentMethod();
        o.items.addAll(items);
        o.itemsTotalMinor = items.stream().mapToLong(OrderItem::lineTotalMinor).sum();
        o.deliveryFeeMinor = deliveryFeeMinor;
        // Freeze the payout at checkout. The customer pays the configured delivery fee.
        double km = Geo.distanceKm(o.pickupLat, o.pickupLng, o.dropoffLat, o.dropoffLng);
        o.courierEarningsMinor = 50_000L + Math.round(km * 10_000);
        o.totalMinor = o.itemsTotalMinor + deliveryFeeMinor;
        o.status = OrderStatus.CREATED;
        o.createdAt = now;
        o.updatedAt = now;
        o.history.add(new OrderStatusChange(null, OrderStatus.CREATED, actor, null, false, now));
        return o;
    }

    /** A normal status change: checked against the graph and the actor's rights. */
    public void transition(OrderStatus to, Actor actor, String reason, Instant now) {
        OrderTransitions.check(this, to, actor, reason);
        changeStatus(to, actor, reason, false, now);
    }

    /** Admin override: any status, no rules, but a reason is mandatory and the row is marked forced. */
    public void force(OrderStatus to, Actor actor, String reason, Instant now) {
        if (!Roles.ADMIN.equals(actor.role())) {
            throw TransitionDeniedException.notAllowed("Only admins can force a status");
        }
        if (reason == null || reason.isBlank()) {
            throw TransitionDeniedException.notAllowed("A reason is required to force a status");
        }
        if (to == status) {
            throw TransitionDeniedException.invalidState(status, to);
        }
        changeStatus(to, actor, reason, true, now);
    }

    /**
     * Gives the order to a courier. Allowed once the restaurant has accepted it and
     * until it is picked up; calling it again for the same courier is harmless.
     */
    public void assignCourier(UUID courier, Instant now) {
        if (courier.equals(courierId)) {
            return; // idempotent retry
        }
        if (courierId != null) {
            throw TransitionDeniedException.notAllowed("Order already has a courier");
        }
        if (status != OrderStatus.ACCEPTED && status != OrderStatus.PREPARING && status != OrderStatus.READY) {
            throw TransitionDeniedException.invalidState(status, status);
        }
        courierId = courier;
        updatedAt = now;
    }

    /**
     * The courier gives the order back before pickup (courier-service then offers it to others).
     * Only the order's own courier, only before PICKED_UP. A repeated call is a no-op.
     */
    public void unassignCourier(UUID courier, Instant now) {
        if (courierId == null) {
            return; // idempotent retry
        }
        if (!courierId.equals(courier)) {
            throw TransitionDeniedException.wrongState("This order is assigned to another courier");
        }
        if (status != OrderStatus.ACCEPTED && status != OrderStatus.PREPARING && status != OrderStatus.READY) {
            throw TransitionDeniedException.wrongState("The order can only be given back before pickup");
        }
        courierId = null;
        updatedAt = now;
    }

    /** Admin: hand any active order (also on the way) to another courier. */
    public void reassignCourier(UUID courier, Instant now) {
        if (status == OrderStatus.CREATED || status.isTerminal()) {
            throw TransitionDeniedException.wrongState("Only an accepted, not yet finished order can get a courier");
        }
        courierId = courier;
        updatedAt = now;
    }

    private void changeStatus(OrderStatus to, Actor actor, String reason, boolean forced, Instant now) {
        history.add(new OrderStatusChange(status, to, actor, reason, forced, now));
        status = to;
        updatedAt = now;
    }

    /** Derived, never stored: see {@link PaymentStatus}. */
    public PaymentStatus paymentStatus() {
        if (paymentMethod == PaymentMethod.CARD) {
            return status == OrderStatus.CANCELLED ? PaymentStatus.REFUNDED : PaymentStatus.PAID;
        }
        return switch (status) {
            case DELIVERED -> PaymentStatus.PAID;
            case CANCELLED -> PaymentStatus.NOT_PAID;
            default -> PaymentStatus.PAY_ON_DELIVERY;
        };
    }

    /** When the order was delivered (the last change to DELIVERED, normal or forced by an admin). */
    public Optional<Instant> deliveredAt() {
        return history.stream()
            .filter(c -> c.getToStatus() == OrderStatus.DELIVERED)
            .map(OrderStatusChange::getChangedAt)
            .max(Instant::compareTo);
    }

    public UUID getId() { return id; }
    public UUID getCustomerId() { return customerId; }
    public UUID getRestaurantId() { return restaurantId; }
    public void identifyCheckout(UUID checkoutId, String checkoutHash) {
        this.checkoutId = checkoutId;
        this.checkoutHash = checkoutHash;
    }

    public String getCheckoutHash() { return checkoutHash; }
    public String getRestaurantName() { return restaurantName; }
    public String getRestaurantAddress() { return restaurantAddress; }
    public double getPickupLat() { return pickupLat; }
    public double getPickupLng() { return pickupLng; }
    public String getDropoffAddress() { return dropoffAddress; }
    public double getDropoffLat() { return dropoffLat; }
    public double getDropoffLng() { return dropoffLng; }
    public String getComment() { return comment; }
    public DeliveryAddress getAddress() { return address; }
    public String getContactPhone() { return contactPhone; }
    public PaymentMethod getPaymentMethod() { return paymentMethod; }
    public UUID getCourierId() { return courierId; }
    public OrderStatus getStatus() { return status; }
    public long getItemsTotalMinor() { return itemsTotalMinor; }
    public long getCourierEarningsMinor() { return courierEarningsMinor == null ? deliveryFeeMinor : courierEarningsMinor; }
    public long getDeliveryFeeMinor() { return deliveryFeeMinor; }
    public long getTotalMinor() { return totalMinor; }
    public int getPrepMinutes() { return prepMinutes; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
    public List<OrderItem> getItems() { return Collections.unmodifiableList(items); }
    public List<OrderStatusChange> getHistory() { return Collections.unmodifiableList(history); }
}

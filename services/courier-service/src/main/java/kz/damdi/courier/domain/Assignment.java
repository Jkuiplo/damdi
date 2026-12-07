package kz.damdi.courier.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/**
 * "Courier X delivers order Y". Keeps a copy of who may watch the delivery
 * (customer, restaurant) and where it goes, so tracking polls every 3 seconds
 * never need a call to order-service.
 */
@Entity
@Table(name = "assignments")
public class Assignment {

    @Id
    private UUID id;
    @Column(name = "order_id")
    private UUID orderId;
    @Column(name = "courier_id")
    private UUID courierId;
    @Column(name = "customer_id")
    private UUID customerId;
    @Column(name = "restaurant_id")
    private UUID restaurantId;
    @Column(name = "pickup_lat")
    private double pickupLat;
    @Column(name = "pickup_lng")
    private double pickupLng;
    @Column(name = "dropoff_lat")
    private double dropoffLat;
    @Column(name = "dropoff_lng")
    private double dropoffLng;
    @Column(name = "assigned_at")
    private Instant assignedAt;

    protected Assignment() {
    }

    public Assignment(UUID orderId, UUID courierId, UUID customerId, UUID restaurantId,
                      double pickupLat, double pickupLng, double dropoffLat, double dropoffLng, Instant now) {
        this.id = UUID.randomUUID();
        this.orderId = orderId;
        this.courierId = courierId;
        this.customerId = customerId;
        this.restaurantId = restaurantId;
        this.pickupLat = pickupLat;
        this.pickupLng = pickupLng;
        this.dropoffLat = dropoffLat;
        this.dropoffLng = dropoffLng;
        this.assignedAt = now;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getCourierId() { return courierId; }
    public UUID getCustomerId() { return customerId; }
    public UUID getRestaurantId() { return restaurantId; }
    public double getPickupLat() { return pickupLat; }
    public double getPickupLng() { return pickupLng; }
    public double getDropoffLat() { return dropoffLat; }
    public double getDropoffLng() { return dropoffLng; }
    public Instant getAssignedAt() { return assignedAt; }
}

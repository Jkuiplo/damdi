package kz.damdi.courier.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@org.hibernate.annotations.DynamicUpdate
@Table(name = "couriers")
public class Courier {

    @Id
    private UUID id;
    @Column(name = "user_id", updatable = false)
    private UUID userId;
    private String name;
    private String phone;
    private String vehicle;
    /** Set by admin. An inactive courier cannot take orders. */
    private boolean active;
    /** Set by the courier: "I am on shift". */
    private boolean available;
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;

    @Column(name = "last_seen_at")
    private Instant lastSeenAt;

    protected Courier() {
    }

    public Courier(UUID userId, String name, String phone, String vehicle, Instant now) {
        this.id = UUID.randomUUID();
        this.userId = userId;
        this.name = name;
        this.phone = phone;
        this.vehicle = vehicle == null || vehicle.isBlank() ? "BICYCLE" : vehicle;
        this.active = true;
        this.available = false;
        this.createdAt = now;
        this.lastSeenAt = now;
    }

    public boolean canTakeOrders() {
        return active && available;
    }

    public UUID getId() { return id; }
    public UUID getUserId() { return userId; }
    public String getName() { return name; }
    public String getPhone() { return phone; }
    public String getVehicle() { return vehicle; }
    public boolean isActive() { return active; }
    public boolean isAvailable() { return available; }
    public Instant getCreatedAt() { return createdAt; }

    public void markSeen(Instant now) { lastSeenAt = now; }

    public void setName(String name) { this.name = name; }
    public void setVehicle(String vehicle) { this.vehicle = vehicle; }
    public void setPhone(String phone) { this.phone = phone; }
    public void setActive(boolean active) { this.active = active; }
    public void setAvailable(boolean available) { this.available = available; }
}

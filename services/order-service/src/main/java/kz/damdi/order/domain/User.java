package kz.damdi.order.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** A login. Lives in order-service (see docs/architecture.md, "Why auth is in order-service"). */
@Entity
@Table(name = "users")
public class User {

    @Id
    private UUID id;
    private String email;
    @Column(name = "password_hash")
    private String passwordHash;
    @Column(name = "full_name")
    private String fullName;
    private String phone;
    private String role;
    @Column(name = "restaurant_id")
    private UUID restaurantId;
    @Column(name = "courier_id")
    private UUID courierId;
    private boolean enabled;
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;

    protected User() {
    }

    public User(String email, String passwordHash, String fullName, String role, Instant now) {
        this.id = UUID.randomUUID();
        this.email = normalizeEmail(email);
        this.passwordHash = passwordHash;
        this.fullName = fullName;
        this.role = role;
        this.enabled = true;
        this.createdAt = now;
    }

    public static String normalizeEmail(String email) {
        return email.trim().toLowerCase();
    }

    public UUID getId() { return id; }
    public String getEmail() { return email; }
    public String getPasswordHash() { return passwordHash; }
    public String getFullName() { return fullName; }
    public String getPhone() { return phone; }
    public String getRole() { return role; }
    public UUID getRestaurantId() { return restaurantId; }
    public UUID getCourierId() { return courierId; }
    public boolean isEnabled() { return enabled; }
    public Instant getCreatedAt() { return createdAt; }

    public void setFullName(String fullName) { this.fullName = fullName; }
    public void setPhone(String phone) { this.phone = phone; }
    public void setRole(String role) { this.role = role; }
    public void setRestaurantId(UUID restaurantId) { this.restaurantId = restaurantId; }
    public void setCourierId(UUID courierId) { this.courierId = courierId; }
    public void setEnabled(boolean enabled) { this.enabled = enabled; }
}

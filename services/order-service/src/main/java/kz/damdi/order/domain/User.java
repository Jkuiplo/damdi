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
    private String language;
    public String getLanguage() { return language; }
    public void setLanguage(String language) { this.language = language; }
    private String role;
    @Column(name = "restaurant_id")
    private UUID restaurantId;
    @Column(name = "courier_id")
    private UUID courierId;
    private boolean enabled;
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;
    @Column(name = "token_version")
    private int tokenVersion;
    @Column(name = "must_change_password")
    private boolean mustChangePassword;
    @Column(name = "failed_logins", insertable = false, updatable = false)   // changed by an atomic UPDATE only
    private int failedLogins;
    @Column(name = "locked_until", insertable = false, updatable = false)    // same
    private Instant lockedUntil;
    @Column(name = "password_changed_at")
    private Instant passwordChangedAt;
    @Column(name = "updated_at")
    private Instant updatedAt;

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

    public int getTokenVersion() { return tokenVersion; }
    public boolean isMustChangePassword() { return mustChangePassword; }
    public Instant getLockedUntil() { return lockedUntil; }
    public int getFailedLogins() { return failedLogins; }
    public Instant getPasswordChangedAt() { return passwordChangedAt; }

    public boolean isLocked(Instant now) {
        return lockedUntil != null && lockedUntil.isAfter(now);
    }

    /** The user chose a new password: old tokens stop working, a temporary password is gone. */
    public void changePassword(String newHash, Instant now) {
        this.passwordHash = newHash;
        this.mustChangePassword = false;
        this.passwordChangedAt = now;
        revokeTokens(now);
    }

    /** An admin set a temporary password: it works only to choose a new one. */
    public void resetPassword(String temporaryHash, Instant now) {
        this.passwordHash = temporaryHash;
        this.mustChangePassword = true;
        revokeTokens(now);
    }

    public void block(Instant now) {
        this.enabled = false;
        revokeTokens(now);
    }

    public void unblock(Instant now) {
        this.enabled = true;
        this.updatedAt = now;
    }

    /** Tokens carry the version they were issued with; raising it makes all of them invalid. */
    private void revokeTokens(Instant now) {
        this.tokenVersion++;
        this.updatedAt = now;
    }

    /** Staff or owner moved to another restaurant: tokens carry restaurantId, so the old ones must go. */
    public void moveToRestaurant(UUID restaurantId, Instant now) {
        this.restaurantId = restaurantId;
        revokeTokens(now);
    }

    /** Roles that can change something in restaurant-service: their revocations are pushed there. */
    public boolean canChangeRestaurantData() {
        return Roles.ADMIN.equals(role) || Roles.RESTAURANT_OWNER.equals(role) || Roles.RESTAURANT_STAFF.equals(role);
    }

    public void touch(Instant now) {
        this.updatedAt = now;
    }

    public void setFullName(String fullName) { this.fullName = fullName; }
    public void setPhone(String phone) { this.phone = phone; }
    public void setRole(String role) { this.role = role; }
    public void setRestaurantId(UUID restaurantId) { this.restaurantId = restaurantId; }
    public void setCourierId(UUID courierId) { this.courierId = courierId; }
}

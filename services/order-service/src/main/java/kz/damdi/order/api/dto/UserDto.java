package kz.damdi.order.api.dto;

import java.time.Instant;
import java.util.UUID;
import kz.damdi.order.domain.User;

/**
 * mustChangePassword: true after an admin password reset; the app then shows only the
 * "set a new password" screen. lockedUntil: set while the account is locked after too many
 * wrong passwords (null otherwise). Both were added in phase 1 (additive).
 */
public record UserDto(UUID id, String email, String fullName, String phone, String role,
                      UUID restaurantId, UUID courierId, boolean enabled, Instant createdAt,
                      boolean mustChangePassword, Instant lockedUntil, String language) {

    public static UserDto from(User u) {
        return new UserDto(u.getId(), u.getEmail(), u.getFullName(), u.getPhone(), u.getRole(),
            u.getRestaurantId(), u.getCourierId(), u.isEnabled(), u.getCreatedAt(),
            u.isMustChangePassword(), u.getLockedUntil(), u.getLanguage());
    }
}

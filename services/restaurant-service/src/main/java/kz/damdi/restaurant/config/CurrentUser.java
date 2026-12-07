package kz.damdi.restaurant.config;

import java.util.UUID;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * The caller, read from the verified JWT. restaurantId is set only for
 * restaurant staff and owners: it scopes what they may change.
 */
public record CurrentUser(UUID userId, String role, UUID restaurantId) {

    public static CurrentUser from(Jwt jwt) {
        return new CurrentUser(
            UUID.fromString(jwt.getSubject()),
            jwt.getClaimAsString("role"),
            uuidOrNull(jwt.getClaimAsString("restaurantId")));
    }

    public boolean isAdmin() {
        return Roles.ADMIN.equals(role);
    }

    /** Admin may manage any restaurant; owner (and, where allowed, staff) only their own. */
    public boolean worksAt(UUID restaurant) {
        return restaurant != null && restaurant.equals(restaurantId);
    }

    private static UUID uuidOrNull(String value) {
        return value == null || value.isBlank() ? null : UUID.fromString(value);
    }
}

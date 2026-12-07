package kz.damdi.order.config;

import java.util.UUID;
import kz.damdi.order.domain.Actor;
import kz.damdi.order.domain.Roles;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * The caller, read from the verified JWT. For user tokens "sub" is the user id;
 * for SERVICE tokens it is the calling service's name.
 */
public record CurrentUser(String subject, String role, UUID restaurantId, UUID courierId) {

    public static CurrentUser from(Jwt jwt) {
        return new CurrentUser(
            jwt.getSubject(),
            jwt.getClaimAsString("role"),
            uuidOrNull(jwt.getClaimAsString("restaurantId")),
            uuidOrNull(jwt.getClaimAsString("courierId")));
    }

    public UUID userId() {
        return Roles.SERVICE.equals(role) ? null : UUID.fromString(subject);
    }

    public boolean is(String r) {
        return r.equals(role);
    }

    public Actor toActor() {
        return new Actor(subject, role, userId(), restaurantId, courierId);
    }

    private static UUID uuidOrNull(String value) {
        return value == null || value.isBlank() ? null : UUID.fromString(value);
    }
}

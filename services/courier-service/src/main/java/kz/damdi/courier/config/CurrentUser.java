package kz.damdi.courier.config;

import java.util.UUID;
import kz.damdi.courier.domain.Roles;
import org.springframework.security.oauth2.jwt.Jwt;

/** The caller, read from the verified JWT. courierId is set for couriers, restaurantId for restaurant users. */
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

    private static UUID uuidOrNull(String value) {
        return value == null || value.isBlank() ? null : UUID.fromString(value);
    }
}

package kz.damdi.restaurant.audit;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Same shape as order-service's audit entries, plus the restaurant. Users live in
 * order-service, so there is no actorName here: the admin page looks names up itself.
 * targetName: the restaurant's current name, or the item/category name stored in details.
 */
public record AuditDto(UUID id, Instant at, UUID actorId, String actorRole, AuditAction action,
                       String targetType, UUID targetId, String targetName,
                       UUID restaurantId, String restaurantName, Map<String, Object> details) {
}

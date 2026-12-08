package kz.damdi.order.audit;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/** actorName/targetName are looked up at read time (null for the system or a deleted user). */
public record AuditDto(UUID id, Instant at, UUID actorId, String actorName, String actorRole, AuditAction action,
                       String targetType, UUID targetId, String targetName, Map<String, Object> details) {
}

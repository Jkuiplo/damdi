package kz.damdi.restaurant.audit;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;
import org.hibernate.annotations.Immutable;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

/** One line of the audit log. Immutable: the table also refuses UPDATE and DELETE (see V2 migration). */
@Entity
@Immutable
@Table(name = "audit_log")
public class AuditEntry {

    public static final String SYSTEM = "SYSTEM";

    @Id
    private UUID id;
    private Instant at;
    @Column(name = "actor_id")
    private UUID actorId;
    @Column(name = "actor_role")
    private String actorRole;
    @Enumerated(EnumType.STRING)
    private AuditAction action;
    @Column(name = "target_type")
    private String targetType;
    @Column(name = "target_id")
    private UUID targetId;
    @Column(name = "restaurant_id")
    private UUID restaurantId;
    /** A JSON object, kept as text in Java and stored as JSONB. */
    @JdbcTypeCode(SqlTypes.JSON)
    private String details;

    protected AuditEntry() {
    }

    AuditEntry(Instant at, UUID actorId, String actorRole, AuditAction action, String targetType, UUID targetId,
               UUID restaurantId, String details) {
        this.id = UUID.randomUUID();
        this.at = at;
        this.actorId = actorId;
        this.actorRole = actorRole;
        this.action = action;
        this.targetType = targetType;
        this.targetId = targetId;
        this.restaurantId = restaurantId;
        this.details = details;
    }

    public UUID getId() { return id; }
    public Instant getAt() { return at; }
    public UUID getActorId() { return actorId; }
    public String getActorRole() { return actorRole; }
    public AuditAction getAction() { return action; }
    public String getTargetType() { return targetType; }
    public UUID getTargetId() { return targetId; }
    public UUID getRestaurantId() { return restaurantId; }
    public String getDetails() { return details; }
}

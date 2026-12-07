package kz.damdi.order.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** One row of the audit trail: who changed the status, when, and why. Never updated. */
@Entity
@Table(name = "order_status_history")
public class OrderStatusChange {

    @Id
    private UUID id;
    @Enumerated(EnumType.STRING)
    @Column(name = "from_status")
    private OrderStatus fromStatus;
    @Enumerated(EnumType.STRING)
    @Column(name = "to_status")
    private OrderStatus toStatus;
    @Column(name = "actor_id")
    private String actorId;
    @Column(name = "actor_role")
    private String actorRole;
    private String reason;
    private boolean forced;
    @Column(name = "changed_at")
    private Instant changedAt;

    protected OrderStatusChange() {
    }

    OrderStatusChange(OrderStatus from, OrderStatus to, Actor actor, String reason, boolean forced, Instant at) {
        this.id = UUID.randomUUID();
        this.fromStatus = from;
        this.toStatus = to;
        this.actorId = actor.id();
        this.actorRole = actor.role();
        this.reason = reason;
        this.forced = forced;
        this.changedAt = at;
    }

    public UUID getId() { return id; }
    public OrderStatus getFromStatus() { return fromStatus; }
    public OrderStatus getToStatus() { return toStatus; }
    public String getActorId() { return actorId; }
    public String getActorRole() { return actorRole; }
    public String getReason() { return reason; }
    public boolean isForced() { return forced; }
    public Instant getChangedAt() { return changedAt; }
}

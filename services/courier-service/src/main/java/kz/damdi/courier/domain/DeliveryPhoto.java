package kz.damdi.courier.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** A delivery proof photo and the result of its AI verification. */
@Entity
@Table(name = "delivery_photos")
public class DeliveryPhoto {

    @Id
    private UUID id;
    @Column(name = "order_id")
    private UUID orderId;
    @Column(name = "courier_id")
    private UUID courierId;
    @Column(name = "object_key")
    private String objectKey;
    @Enumerated(EnumType.STRING)
    private PhotoStatus status;
    private Double confidence;
    private String reason;
    @Column(name = "result_key")
    private String resultKey;
    @Column(name = "created_at")
    private Instant createdAt;
    @Column(name = "verified_at")
    private Instant verifiedAt;

    protected DeliveryPhoto() {
    }

    public DeliveryPhoto(UUID id, UUID orderId, UUID courierId, String objectKey, Instant now) {
        this.id = id;
        this.orderId = orderId;
        this.courierId = courierId;
        this.objectKey = objectKey;
        this.status = PhotoStatus.PENDING;
        this.createdAt = now;
    }

    /** Records the verifier's verdict. Returns false if a verdict was already recorded (duplicate event). */
    public boolean recordResult(boolean verified, Double confidence, String reason, String resultKey, Instant now) {
        if (status != PhotoStatus.PENDING) {
            return false;
        }
        this.status = verified ? PhotoStatus.VERIFIED : PhotoStatus.REJECTED;
        this.confidence = confidence;
        this.reason = reason;
        this.resultKey = resultKey;
        this.verifiedAt = now;
        return true;
    }

    public UUID getId() { return id; }
    public UUID getOrderId() { return orderId; }
    public UUID getCourierId() { return courierId; }
    public String getObjectKey() { return objectKey; }
    public PhotoStatus getStatus() { return status; }
    public Double getConfidence() { return confidence; }
    public String getReason() { return reason; }
    public String getResultKey() { return resultKey; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getVerifiedAt() { return verifiedAt; }
}

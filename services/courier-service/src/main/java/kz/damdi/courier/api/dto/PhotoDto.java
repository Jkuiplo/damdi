package kz.damdi.courier.api.dto;

import java.time.Instant;
import java.util.UUID;
import kz.damdi.courier.domain.DeliveryPhoto;
import kz.damdi.courier.domain.PhotoStatus;

/** downloadUrl is a short-lived presigned GET URL (the bucket itself is private). */
public record PhotoDto(UUID id, UUID orderId, PhotoStatus status, Double confidence, String reason,
                       Instant createdAt, Instant verifiedAt, String downloadUrl) {

    public static PhotoDto from(DeliveryPhoto p, String downloadUrl) {
        return new PhotoDto(p.getId(), p.getOrderId(), p.getStatus(), p.getConfidence(), p.getReason(),
            p.getCreatedAt(), p.getVerifiedAt(), downloadUrl);
    }
}

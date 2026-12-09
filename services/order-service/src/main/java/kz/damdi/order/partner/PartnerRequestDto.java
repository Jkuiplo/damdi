package kz.damdi.order.partner;

import java.time.Instant;
import java.util.UUID;

/** contactKind: PHONE or EMAIL, so the admin app can offer "call" or "write". */
public record PartnerRequestDto(UUID id, String name, String restaurantName, String contact, String contactKind,
                                String message, PartnerRequestStatus status, String note, UUID restaurantId,
                                String handledByName, Instant createdAt, Instant updatedAt) {

    static PartnerRequestDto from(PartnerRequest r, String handledByName) {
        return new PartnerRequestDto(r.getId(), r.getName(), r.getRestaurantName(), r.getContact(),
            r.getContact().contains("@") ? "EMAIL" : "PHONE", r.getMessage(), r.getStatus(), r.getNote(),
            r.getRestaurantId(), handledByName, r.getCreatedAt(), r.getUpdatedAt());
    }
}

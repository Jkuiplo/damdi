package kz.damdi.order.partner;

import jakarta.validation.constraints.Size;
import java.util.UUID;

/** Admin: any of the three; null = leave as is. restaurantId only together with status CREATED. */
public record PartnerRequestUpdate(PartnerRequestStatus status, @Size(max = 500) String note, UUID restaurantId) {
}

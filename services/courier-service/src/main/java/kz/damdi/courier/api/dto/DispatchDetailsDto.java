package kz.damdi.courier.api.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/** Admin view of one order: whom it was offered to, and every courier it had. */
public record DispatchDetailsDto(UUID orderId, String status, List<OfferLine> offers, List<CourierLine> couriers) {

    public record OfferLine(UUID courierId, String courierName, String status, double distanceKm, Instant offeredAt,
                            Instant answeredAt) {
    }

    /** releaseReason: GIVEN_BACK, REASSIGNED, CANCELLED, or null for the current one. */
    public record CourierLine(UUID courierId, String courierName, Instant assignedAt, Instant releasedAt,
                              String releaseReason, Instant finishedAt) {
    }
}

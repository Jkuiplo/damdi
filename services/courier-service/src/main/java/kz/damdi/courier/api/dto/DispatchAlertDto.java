package kz.damdi.courier.api.dto;

import java.time.Instant;
import java.util.UUID;

/** An order nobody accepted: every courier near enough declined it or let the offer run out. */
public record DispatchAlertDto(UUID orderId, String restaurantName, String dropoffAddress, Instant since,
                               int offersMade) {
}

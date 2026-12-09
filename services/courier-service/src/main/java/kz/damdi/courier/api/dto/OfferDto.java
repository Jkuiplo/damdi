package kz.damdi.courier.api.dto;

import java.time.Instant;
import java.util.UUID;

/**
 * "Do you take this order?" for the courier app. secondsLeft is computed by the server, so a phone
 * with a wrong clock still shows the right countdown; expiresAt is there for completeness.
 */
public record OfferDto(UUID offerId, UUID orderId, String restaurantName, String restaurantAddress,
                       double pickupLat, double pickupLng, String dropoffAddress, double dropoffLat,
                       double dropoffLng, double distanceKm, long cashToCollectMinor, Instant expiresAt,
                       long secondsLeft) {
}

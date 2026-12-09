package kz.damdi.courier.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import java.util.UUID;

/**
 * From order-service after a status change that matters for offering the order: cooking started,
 * ready, cancelled (and any admin override). Carries what an offer shows, so offering never has
 * to call order-service. cashToCollectMinor: 0 when paid by card.
 */
public record OrderUpdate(@NotNull UUID orderId, @NotBlank String status, UUID courierId, @NotNull UUID restaurantId,
                          @NotNull UUID customerId, @NotBlank String restaurantName, @NotBlank String restaurantAddress,
                          double pickupLat, double pickupLng, @NotBlank String dropoffAddress, double dropoffLat,
                          double dropoffLng, long cashToCollectMinor) {
}

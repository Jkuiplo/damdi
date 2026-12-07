package kz.damdi.order.api.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

/** What the customer sends. Note: no prices here; they are looked up server-side. */
public record CreateOrderRequest(
    @NotNull UUID restaurantId,
    @NotEmpty @Size(max = 50) List<@Valid Line> items,
    @NotBlank @Size(max = 300) String dropoffAddress,
    @DecimalMin("-90") @DecimalMax("90") double dropoffLat,
    @DecimalMin("-180") @DecimalMax("180") double dropoffLng,
    @Size(max = 500) String comment) {

    public record Line(@NotNull UUID menuItemId, @Min(1) @Max(50) int quantity) {
    }
}

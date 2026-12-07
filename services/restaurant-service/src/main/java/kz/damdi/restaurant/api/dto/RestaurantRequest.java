package kz.damdi.restaurant.api.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RestaurantRequest(
    @NotBlank @Size(max = 120) String name,
    @Size(max = 1000) String description,
    @NotBlank @Size(max = 60) String cuisine,
    @NotBlank @Size(max = 300) String address,
    @DecimalMin("-90") @DecimalMax("90") double lat,
    @DecimalMin("-180") @DecimalMax("180") double lng,
    @Size(max = 500) String imageUrl,
    @Min(1) @Max(180) Integer avgPrepMinutes) {
}

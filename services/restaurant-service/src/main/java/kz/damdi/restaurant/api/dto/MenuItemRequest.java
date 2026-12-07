package kz.damdi.restaurant.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.util.UUID;

public record MenuItemRequest(
    @NotNull UUID categoryId,
    @NotBlank @Size(max = 120) String name,
    @Size(max = 1000) String description,
    @PositiveOrZero long priceMinor,
    @Size(max = 500) String imageUrl,
    Boolean available) {
}

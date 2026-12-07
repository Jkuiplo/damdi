package kz.damdi.restaurant.api.dto;

import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

public record ItemLookupRequest(@NotNull UUID restaurantId, @NotEmpty @Size(max = 100) List<UUID> itemIds) {
}

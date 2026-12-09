package kz.damdi.order.api.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

/** Stars for some or all dishes of one order; dishes left out can be rated later (in the window). */
public record RateDishesRequest(@NotEmpty @Size(max = 50) List<@Valid Rating> ratings) {

    public record Rating(@NotNull UUID menuItemId, @Min(1) @Max(5) int stars) {
    }
}

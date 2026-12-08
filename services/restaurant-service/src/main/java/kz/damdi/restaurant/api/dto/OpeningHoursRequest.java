package kz.damdi.restaurant.api.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/** The whole week. A day that is not listed is closed; an empty list = no fixed hours (always open). */
public record OpeningHoursRequest(@NotNull @Size(max = 7) List<@Valid @NotNull OpeningHoursDto> days) {
}

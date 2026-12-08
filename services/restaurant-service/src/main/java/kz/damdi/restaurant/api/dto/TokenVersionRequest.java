package kz.damdi.restaurant.api.dto;

import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record TokenVersionRequest(@NotNull @Min(0) Integer version) {
}

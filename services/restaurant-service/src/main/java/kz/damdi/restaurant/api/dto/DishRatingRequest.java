package kz.damdi.restaurant.api.dto;

import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.PositiveOrZero;
import java.math.BigDecimal;

/** From order-service: the dish's totals, recalculated from all its ratings (not "+1"). */
public record DishRatingRequest(
    @PositiveOrZero int count,
    @NotNull @DecimalMin("0") @DecimalMax("5") BigDecimal average) {
}

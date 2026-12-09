package kz.damdi.restaurant.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;

/** Per portion, whole numbers; every field is optional (null = not given). */
public record NutritionDto(
    @Min(1) @Max(5000) Integer weightGrams,
    @Min(0) @Max(5000) Integer kcal,
    @Min(0) @Max(1000) Integer proteinG,
    @Min(0) @Max(1000) Integer fatG,
    @Min(0) @Max(1000) Integer carbsG) {
}

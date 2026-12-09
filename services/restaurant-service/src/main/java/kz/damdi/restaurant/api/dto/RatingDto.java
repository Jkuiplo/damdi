package kz.damdi.restaurant.api.dto;

import java.math.BigDecimal;

/**
 * A dish's rating. average is null below {@link #MIN_COUNT} ratings, so one early rating
 * cannot make a dish look like 1.0 (the app shows "New"). The rule lives here, so every
 * client shows the same thing.
 */
public record RatingDto(int count, BigDecimal average) {

    public static final int MIN_COUNT = 3;

    public static RatingDto of(int count, BigDecimal average) {
        return new RatingDto(count, count >= MIN_COUNT ? average : null);
    }
}

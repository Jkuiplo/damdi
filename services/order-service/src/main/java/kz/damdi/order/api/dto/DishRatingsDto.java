package kz.damdi.order.api.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * The "How was the food?" form of one order: each dish with the customer's stars (null = not
 * rated yet). canRate = delivered, not older than rateUntil, and at least one dish unrated.
 */
public record DishRatingsDto(UUID orderId, String restaurantName, Instant deliveredAt, Instant rateUntil,
                             boolean canRate, List<Dish> dishes) {

    public record Dish(UUID menuItemId, String name, Integer stars) {
    }
}

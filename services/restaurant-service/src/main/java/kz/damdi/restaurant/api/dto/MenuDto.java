package kz.damdi.restaurant.api.dto;

import java.util.List;

/** A restaurant with its menu grouped by category, ready for the menu screen. */
public record MenuDto(RestaurantDto restaurant, List<CategoryDto> categories) {
}

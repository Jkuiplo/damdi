package kz.damdi.restaurant.api.dto;

import java.util.UUID;
import kz.damdi.restaurant.domain.Restaurant;

public record RestaurantDto(UUID id, String name, String description, String cuisine, String address,
                            double lat, double lng, String imageUrl, int avgPrepMinutes, boolean active) {

    public static RestaurantDto from(Restaurant r) {
        return new RestaurantDto(r.getId(), r.getName(), r.getDescription(), r.getCuisine(), r.getAddress(),
            r.getLat(), r.getLng(), r.getImageUrl(), r.getAvgPrepMinutes(), r.isActive());
    }
}

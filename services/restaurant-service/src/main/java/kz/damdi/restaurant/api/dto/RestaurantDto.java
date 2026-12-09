package kz.damdi.restaurant.api.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import kz.damdi.restaurant.domain.Restaurant;
import kz.damdi.restaurant.service.OpenStatus;

/**
 * Fields after "active" were added in phase 2 (additive):
 * openingHours (empty = no fixed hours), acceptingOrders (owner's pause),
 * openNow (active AND accepting AND within the hours), opensAt (next opening when closed by the hours).
 * Phase 3: imageUrl is a short-lived presigned link for an uploaded picture (same field, same meaning).
 */
public record RestaurantDto(UUID id, String name, String description, String cuisine, String address,
                            double lat, double lng, String imageUrl, int avgPrepMinutes, boolean active,
                            String phone, List<OpeningHoursDto> openingHours, boolean acceptingOrders,
                            boolean openNow, Instant opensAt) {

    public static RestaurantDto from(Restaurant r, OpenStatus.Status status, String imageUrl) {
        return new RestaurantDto(r.getId(), r.getName(), r.getDescription(), r.getCuisine(), r.getAddress(),
            r.getLat(), r.getLng(), imageUrl, r.getAvgPrepMinutes(), r.isActive(),
            r.getPhone(), r.getOpeningHours().stream().map(OpeningHoursDto::from).toList(), r.isAcceptingOrders(),
            status.openNow(), status.opensAt());
    }
}

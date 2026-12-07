package kz.damdi.courier.api.dto;

import java.util.UUID;

/** Everything the live tracking map needs in one poll. courierLocation is null until the courier sends a position. */
public record TrackingDto(UUID orderId, UUID courierId, String courierName, String vehicle,
                          LocationDto courierLocation, Point pickup, Point dropoff) {

    public record Point(double lat, double lng) {
    }
}

package kz.damdi.courier.api.dto;

import java.time.Instant;
import kz.damdi.courier.domain.CourierLocation;

public record LocationDto(double lat, double lng, Double heading, Instant updatedAt) {

    public static LocationDto from(CourierLocation l) {
        return l == null ? null : new LocationDto(l.getLat(), l.getLng(), l.getHeading(), l.getUpdatedAt());
    }
}

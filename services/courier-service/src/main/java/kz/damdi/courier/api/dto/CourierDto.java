package kz.damdi.courier.api.dto;

import java.util.UUID;
import kz.damdi.courier.domain.Courier;

public record CourierDto(UUID id, UUID userId, String name, String phone, String vehicle, boolean active,
                         boolean available, LocationDto location) {

    public static CourierDto from(Courier c, LocationDto location) {
        return new CourierDto(c.getId(), c.getUserId(), c.getName(), c.getPhone(), c.getVehicle(), c.isActive(),
            c.isAvailable(), location);
    }
}

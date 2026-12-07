package kz.damdi.order.api.dto;

import java.time.Instant;
import java.util.UUID;
import kz.damdi.order.domain.User;

public record UserDto(UUID id, String email, String fullName, String phone, String role,
                      UUID restaurantId, UUID courierId, boolean enabled, Instant createdAt) {

    public static UserDto from(User u) {
        return new UserDto(u.getId(), u.getEmail(), u.getFullName(), u.getPhone(), u.getRole(),
            u.getRestaurantId(), u.getCourierId(), u.isEnabled(), u.getCreatedAt());
    }
}

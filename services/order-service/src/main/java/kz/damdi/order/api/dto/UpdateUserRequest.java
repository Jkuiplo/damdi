package kz.damdi.order.api.dto;

import jakarta.validation.constraints.Size;
import java.util.UUID;

/** Partial update: null fields are left unchanged. The role cannot be changed (create a new user instead). */
public record UpdateUserRequest(
    @Size(max = 120) String fullName,
    @Size(max = 30) String phone,
    Boolean enabled,
    UUID restaurantId) {
}

package kz.damdi.order.api.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;
import java.util.UUID;

/**
 * Admin creates any kind of user. restaurantId is required for staff/owners;
 * vehicle is used for couriers (their profile is created in courier-service).
 */
public record CreateUserRequest(
    @NotBlank @Email @Size(max = 200) String email,
    @NotBlank @Size(min = 8, max = 100) String password,
    @NotBlank @Size(max = 120) String fullName,
    @Size(max = 30) String phone,
    @NotBlank @Pattern(regexp = "CUSTOMER|RESTAURANT_STAFF|RESTAURANT_OWNER|COURIER|ADMIN") String role,
    UUID restaurantId,
    @Size(max = 30) String vehicle) {
}

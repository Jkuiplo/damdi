package kz.damdi.order.api.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Self-registration is for customers only; other roles are created by an admin. */
public record RegisterRequest(
    @NotBlank @Email @Size(max = 200) String email,
    @NotBlank @Size(min = 8, max = 100) String password,
    @NotBlank @Size(max = 120) String fullName,
    @Size(max = 30) String phone) {
}

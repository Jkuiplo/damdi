package kz.damdi.order.api.dto;

import jakarta.validation.constraints.Email;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Role and restaurant come exclusively from the authenticated owner's scope. */
public record CreateStaffRequest(
    @NotBlank @Email @Size(max = 200) String email,
    @NotBlank @Size(max = 120) String fullName,
    @Size(max = 30) String phone) {
}

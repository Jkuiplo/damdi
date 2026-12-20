package kz.damdi.order.api.dto;

import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/** The user's own name and phone. A null field is left as it is; an empty phone removes it. */
public record UpdateProfileRequest(
    @Size(max = 120) @Pattern(regexp = ".*\\S.*", message = "must not be blank") String fullName,
    @Size(max = 30) String phone, @Pattern(regexp = "[a-z]{2,3}") String language) {
    public UpdateProfileRequest(String fullName, String phone) { this(fullName, phone, null); }
}

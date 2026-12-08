package kz.damdi.order.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/**
 * currentPassword is required, except right after an admin reset (mustChangePassword): then the
 * token itself was just obtained with the temporary password.
 */
public record ChangePasswordRequest(@Size(max = 100) String currentPassword,
                                    @NotBlank @Size(min = 8, max = 100) String newPassword) {
}

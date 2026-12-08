package kz.damdi.order.api.dto;

/** Shown to the admin once. It is not stored in plain text and never logged. */
public record ResetPasswordResponse(String temporaryPassword) {
}

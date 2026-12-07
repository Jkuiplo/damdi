package kz.damdi.courier.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** Sent by the photo-verifier function after it has checked an uploaded photo. */
public record VerificationResult(
    @NotBlank @Size(max = 300) String objectKey,
    @NotNull Boolean verified,
    Double confidence,
    @Size(max = 500) String reason,
    @Size(max = 300) String resultKey) {
}

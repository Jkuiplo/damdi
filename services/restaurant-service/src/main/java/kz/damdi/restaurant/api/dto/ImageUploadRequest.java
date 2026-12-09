package kz.damdi.restaurant.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import java.util.UUID;

/** Asks for an upload link for one picture of the restaurant itself or of one of its dishes. */
public record ImageUploadRequest(
    @NotNull Target target,
    @NotNull UUID targetId,
    @NotBlank String contentType,
    @Positive long sizeBytes) {

    public enum Target { RESTAURANT, MENU_ITEM }
}

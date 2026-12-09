package kz.damdi.restaurant.api.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

/** Confirms an upload: the key from the upload-url response. */
public record ImageRequest(@NotBlank @Size(max = 300) String key) {
}

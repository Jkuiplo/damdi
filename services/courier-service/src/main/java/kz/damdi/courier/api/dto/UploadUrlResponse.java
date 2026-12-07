package kz.damdi.courier.api.dto;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/** The client uploads the file itself: method + url + headers, straight to object storage. */
public record UploadUrlResponse(UUID photoId, String method, String url, Map<String, String> headers,
                                Instant expiresAt) {
}

package kz.damdi.restaurant.api.dto;

import java.time.Instant;
import java.util.Map;

/**
 * PUT the file to uploadUrl with these headers before expiresAt, then confirm with
 * PUT .../image {"key": key}. maxBytes tells the client the limit.
 */
public record ImageUploadResponse(String uploadUrl, String method, Map<String, String> headers, String key,
                                  Instant expiresAt, long maxBytes) {
}

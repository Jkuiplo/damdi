package kz.damdi.restaurant.storage;

import java.net.URI;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;

/**
 * The private picture bucket, reached by clients only through presigned URLs. Business code
 * depends on this interface, never on a cloud SDK; S3ImageStorage is the S3-compatible
 * implementation (MinIO, Yandex Object Storage, AWS S3: only config differs).
 */
public interface ImageStorage {

    /** A URL the client may PUT one file to, with the headers it must send. */
    record PresignedUpload(URI url, String method, Map<String, String> headers, Instant expiresAt) {
    }

    /** The size and type of a stored object. */
    record StoredObject(long sizeBytes, String contentType) {
    }

    /** Content type and size are part of the signature: the upload must match them exactly. */
    PresignedUpload presignUpload(String key, String contentType, long sizeBytes);

    /** A URL to show the picture, valid until {@code expiresAt}. */
    record PresignedDownload(URI url, Instant expiresAt) {
    }

    PresignedDownload presignDownload(String key);

    Optional<StoredObject> find(String key);

    /** The first {@code count} bytes (or fewer, for a shorter object). */
    byte[] readStart(String key, int count);

    /** Copies within the bucket, storing {@code contentType} as the new object's type. */
    void copy(String fromKey, String toKey, String contentType);

    void delete(String key);
}

package kz.damdi.courier.storage;

import java.net.URI;
import java.time.Instant;
import java.util.Map;

/**
 * Private file storage reached only through presigned URLs. Business code depends
 * on this interface, never on a cloud SDK; S3FileStorage is the S3-compatible
 * implementation (MinIO, Yandex Object Storage, AWS S3: only config differs).
 */
public interface FileStorage {

    /** A URL the client may PUT one file to, with the headers it must send. */
    record PresignedUpload(URI url, String method, Map<String, String> headers, Instant expiresAt) {
    }

    PresignedUpload presignUpload(String key, String contentType);

    URI presignDownload(String key);
}

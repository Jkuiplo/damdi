package kz.damdi.restaurant.storage;

import java.net.URI;
import java.net.URL;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.core.sync.ResponseTransformer;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Client;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.HeadObjectResponse;
import software.amazon.awssdk.services.s3.model.MetadataDirective;
import software.amazon.awssdk.services.s3.model.NoSuchKeyException;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.model.S3Exception;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

/**
 * S3-compatible implementation, same two URL modes as courier-service's photo storage:
 * <ul>
 *   <li><b>direct</b> ({@code S3_PUBLIC_ENDPOINT} set, e.g. in the cloud): absolute URLs to
 *       that endpoint; browsers talk to object storage directly.</li>
 *   <li><b>via gateway</b> ({@code S3_PUBLIC_ENDPOINT} empty, local default): signed for the
 *       internal endpoint, but only path + query are returned ("/catalog-images/...?X-Amz-...").
 *       The gateway forwards them to storage with the internal Host, so the signature holds.</li>
 * </ul>
 * Presigning is pure computation; the client (head, range read, copy, delete) talks to the
 * internal endpoint.
 */
public class S3ImageStorage implements ImageStorage {

    private final StorageProperties cfg;
    private final S3Presigner presigner;
    private final S3Client client;
    private final boolean viaGateway;

    public S3ImageStorage(StorageProperties cfg) {
        this.cfg = cfg;
        this.viaGateway = cfg.publicEndpoint() == null || cfg.publicEndpoint().isBlank();
        var credentials = StaticCredentialsProvider.create(AwsBasicCredentials.create(cfg.accessKey(), cfg.secretKey()));
        var s3Config = S3Configuration.builder().pathStyleAccessEnabled(cfg.pathStyle()).build();
        this.presigner = S3Presigner.builder()
            .endpointOverride(URI.create(viaGateway ? cfg.endpoint() : cfg.publicEndpoint()))
            .region(Region.of(cfg.region()))
            .credentialsProvider(credentials)
            .serviceConfiguration(s3Config)
            .build();
        this.client = S3Client.builder()
            .endpointOverride(URI.create(cfg.endpoint()))
            .region(Region.of(cfg.region()))
            .credentialsProvider(credentials)
            .serviceConfiguration(s3Config)
            .build();
    }

    @Override
    public PresignedUpload presignUpload(String key, String contentType, long sizeBytes) {
        PutObjectRequest put = PutObjectRequest.builder()
            .bucket(cfg.bucket()).key(key).contentType(contentType).contentLength(sizeBytes).build();
        URL signed = presigner.presignPutObject(PutObjectPresignRequest.builder()
            .signatureDuration(cfg.uploadUrlTtl()).putObjectRequest(put).build()).url();
        // Content-Length is set by the browser itself (it may not be set by script)
        return new PresignedUpload(forClient(signed), "PUT", Map.of("Content-Type", contentType),
            Instant.now().plus(cfg.uploadUrlTtl()));
    }

    @Override
    public PresignedDownload presignDownload(String key) {
        GetObjectRequest get = GetObjectRequest.builder().bucket(cfg.bucket()).key(key).build();
        URL signed = presigner.presignGetObject(GetObjectPresignRequest.builder()
            .signatureDuration(cfg.downloadUrlTtl()).getObjectRequest(get).build()).url();
        return new PresignedDownload(forClient(signed), Instant.now().plus(cfg.downloadUrlTtl()));
    }

    @Override
    public Optional<StoredObject> find(String key) {
        try {
            HeadObjectResponse head = client.headObject(b -> b.bucket(cfg.bucket()).key(key));
            return Optional.of(new StoredObject(head.contentLength(), head.contentType()));
        } catch (NoSuchKeyException e) {
            return Optional.empty();
        } catch (S3Exception e) {
            if (e.statusCode() == 404) {     // HEAD has no body, so some servers give a plain 404
                return Optional.empty();
            }
            throw e;
        }
    }

    @Override
    public byte[] readStart(String key, int count) {
        return client.getObject(b -> b.bucket(cfg.bucket()).key(key).range("bytes=0-" + (count - 1)),
            ResponseTransformer.toBytes()).asByteArray();
    }

    @Override
    public void copy(String fromKey, String toKey, String contentType) {
        client.copyObject(b -> b.sourceBucket(cfg.bucket()).sourceKey(fromKey)
            .destinationBucket(cfg.bucket()).destinationKey(toKey)
            .metadataDirective(MetadataDirective.REPLACE).contentType(contentType)
            .cacheControl("private, max-age=86400"));   // final keys never change content
    }

    @Override
    public void delete(String key) {
        client.deleteObject(b -> b.bucket(cfg.bucket()).key(key));
    }

    private URI forClient(URL signed) {
        // URL.getFile() = path + query, i.e. everything after the host
        return URI.create(viaGateway ? signed.getFile() : signed.toString());
    }
}

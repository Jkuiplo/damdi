package kz.damdi.courier.storage;

import java.net.URI;
import java.time.Instant;
import java.util.Map;
import kz.damdi.courier.config.DamdiProperties;
import software.amazon.awssdk.auth.credentials.AwsBasicCredentials;
import software.amazon.awssdk.auth.credentials.StaticCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.s3.S3Configuration;
import software.amazon.awssdk.services.s3.model.GetObjectRequest;
import software.amazon.awssdk.services.s3.model.PutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.S3Presigner;
import software.amazon.awssdk.services.s3.presigner.model.GetObjectPresignRequest;
import software.amazon.awssdk.services.s3.presigner.model.PresignedPutObjectRequest;
import software.amazon.awssdk.services.s3.presigner.model.PutObjectPresignRequest;

/**
 * S3-compatible implementation. Presigning is pure computation (a signature over
 * the URL), so no network call happens here. The presigner is built with the PUBLIC
 * endpoint: the signature covers the host name, so the URL must already contain the
 * host the browser will call (e.g. http://localhost:9000), not the internal one.
 */
public class S3FileStorage implements FileStorage {

    private final S3Presigner presigner;
    private final DamdiProperties.Storage cfg;

    public S3FileStorage(DamdiProperties.Storage cfg) {
        this.cfg = cfg;
        this.presigner = S3Presigner.builder()
            .endpointOverride(URI.create(cfg.publicEndpoint()))
            .region(Region.of(cfg.region()))
            .credentialsProvider(StaticCredentialsProvider.create(
                AwsBasicCredentials.create(cfg.accessKey(), cfg.secretKey())))
            .serviceConfiguration(S3Configuration.builder().pathStyleAccessEnabled(cfg.pathStyle()).build())
            .build();
    }

    @Override
    public PresignedUpload presignUpload(String key, String contentType) {
        PutObjectRequest put = PutObjectRequest.builder()
            .bucket(cfg.bucketRaw())
            .key(key)
            .contentType(contentType)   // signed: the client must send exactly this Content-Type
            .build();
        PresignedPutObjectRequest signed = presigner.presignPutObject(PutObjectPresignRequest.builder()
            .signatureDuration(cfg.uploadUrlTtl())
            .putObjectRequest(put)
            .build());
        return new PresignedUpload(URI.create(signed.url().toString()), "PUT",
            Map.of("Content-Type", contentType), Instant.now().plus(cfg.uploadUrlTtl()));
    }

    @Override
    public URI presignDownload(String key) {
        GetObjectRequest get = GetObjectRequest.builder().bucket(cfg.bucketRaw()).key(key).build();
        return URI.create(presigner.presignGetObject(GetObjectPresignRequest.builder()
            .signatureDuration(cfg.downloadUrlTtl())
            .getObjectRequest(get)
            .build()).url().toString());
    }
}

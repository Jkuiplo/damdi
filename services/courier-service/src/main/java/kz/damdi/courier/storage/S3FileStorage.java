package kz.damdi.courier.storage;

import java.net.URI;
import java.net.URL;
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
 * the URL), so no network call happens here. The signature covers the host name, so
 * the URL must name the host the request will finally arrive with. Two modes:
 * <ul>
 *   <li><b>direct</b> ({@code S3_PUBLIC_ENDPOINT} set, e.g. in the cloud): absolute URLs to
 *       that endpoint; clients talk to object storage directly.</li>
 *   <li><b>via gateway</b> ({@code S3_PUBLIC_ENDPOINT} empty, local default): signed for the
 *       internal endpoint, but only path + query are returned ("/raw-uploads/...?X-Amz-...").
 *       The browser sends it to whatever origin it is on (localhost, a LAN IP, HTTP or HTTPS)
 *       and the gateway forwards it to storage with the internal Host, so the signature holds.</li>
 * </ul>
 */
public class S3FileStorage implements FileStorage {

    private final S3Presigner presigner;
    private final DamdiProperties.Storage cfg;
    private final boolean viaGateway;

    public S3FileStorage(DamdiProperties.Storage cfg) {
        this.cfg = cfg;
        this.viaGateway = cfg.publicEndpoint() == null || cfg.publicEndpoint().isBlank();
        this.presigner = S3Presigner.builder()
            .endpointOverride(URI.create(viaGateway ? cfg.endpoint() : cfg.publicEndpoint()))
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
        return new PresignedUpload(forClient(signed.url()), "PUT",
            Map.of("Content-Type", contentType), Instant.now().plus(cfg.uploadUrlTtl()));
    }

    @Override
    public URI presignDownload(String key) {
        GetObjectRequest get = GetObjectRequest.builder().bucket(cfg.bucketRaw()).key(key).build();
        return forClient(presigner.presignGetObject(GetObjectPresignRequest.builder()
            .signatureDuration(cfg.downloadUrlTtl())
            .getObjectRequest(get)
            .build()).url());
    }

    private URI forClient(URL signed) {
        // URL.getFile() = path + query, i.e. everything after the host
        return URI.create(viaGateway ? signed.getFile() : signed.toString());
    }
}

package kz.damdi.courier.storage;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import kz.damdi.courier.config.DamdiProperties;
import org.junit.jupiter.api.Test;

class S3FileStorageTest {

    private final S3FileStorage storage = new S3FileStorage(new DamdiProperties.Storage(
        "http://minio:9000", "http://localhost:9000", "us-east-1", "key", "secret", true,
        "raw-uploads", Duration.ofMinutes(5), Duration.ofMinutes(10)));

    @Test
    void uploadUrlUsesPublicHostPathStyleAndSignsContentType() {
        var upload = storage.presignUpload("deliveries/o1/p1.jpg", "image/jpeg");
        String url = upload.url().toString();
        // Browsers cannot resolve "minio": the URL must use the public endpoint.
        assertThat(url).startsWith("http://localhost:9000/raw-uploads/deliveries/o1/p1.jpg?");
        assertThat(url).contains("X-Amz-Signature=").contains("X-Amz-Expires=300");
        assertThat(url).contains("content-type"); // part of the signed headers
        assertThat(upload.method()).isEqualTo("PUT");
        assertThat(upload.headers()).containsEntry("Content-Type", "image/jpeg");
    }

    @Test
    void withoutPublicEndpointUrlsAreRelativeForTheGateway() {
        var viaGateway = new S3FileStorage(new DamdiProperties.Storage(
            "http://minio:9000", "", "us-east-1", "key", "secret", true,
            "raw-uploads", Duration.ofMinutes(5), Duration.ofMinutes(10)));
        String url = viaGateway.presignUpload("deliveries/o1/p1.jpg", "image/jpeg").url().toString();
        // no scheme/host: the browser uses its own origin, the gateway forwards to storage
        assertThat(url).startsWith("/raw-uploads/deliveries/o1/p1.jpg?").contains("X-Amz-Signature=");
        assertThat(viaGateway.presignDownload("deliveries/o1/p1.jpg").toString()).startsWith("/raw-uploads/");
    }

    @Test
    void downloadUrlIsPresignedToo() {
        String url = storage.presignDownload("deliveries/o1/p1.jpg").toString();
        assertThat(url).startsWith("http://localhost:9000/raw-uploads/").contains("X-Amz-Expires=600");
    }
}

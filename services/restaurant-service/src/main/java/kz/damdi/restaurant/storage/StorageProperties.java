package kz.damdi.restaurant.storage;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** damdi.storage.* (see application.yml): where pictures live and how long links stay valid. */
@ConfigurationProperties("damdi.storage")
public record StorageProperties(String endpoint, String publicEndpoint, String region, String accessKey,
                                String secretKey, boolean pathStyle, String bucket, Duration uploadUrlTtl,
                                Duration downloadUrlTtl, long maxImageBytes) {
}

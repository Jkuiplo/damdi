package kz.damdi.courier.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Typed view of the "damdi.*" settings in application.yml (all fed by env vars). */
@ConfigurationProperties(prefix = "damdi")
public record DamdiProperties(Jwt jwt, Services services, Storage storage, Routing routing, Geocoding geocoding) {

    public record Jwt(String secret, String issuer, Duration serviceTokenTtl) {
    }

    public record Services(String orderUrl, Duration connectTimeout, Duration readTimeout) {
    }

    public record Storage(String endpoint, String publicEndpoint, String region, String accessKey, String secretKey,
                          boolean pathStyle, String bucketRaw, Duration uploadUrlTtl, Duration downloadUrlTtl) {
    }

    public record Geocoding(String provider, String nominatimUrl, String twogisUrl, String twogisKey,
                            String userAgent, String language, Duration timeout) {
    }

    public record Routing(String provider, String osrmUrl, String twogisUrl, String twogisKey, Duration timeout) {
    }
}

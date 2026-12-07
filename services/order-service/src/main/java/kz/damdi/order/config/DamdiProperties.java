package kz.damdi.order.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Typed view of the "damdi.*" settings in application.yml (all fed by env vars). */
@ConfigurationProperties(prefix = "damdi")
public record DamdiProperties(Jwt jwt, Services services, Orders orders, Analytics analytics) {

    public record Jwt(String secret, String issuer, Duration tokenTtl, Duration serviceTokenTtl) {
    }

    public record Services(String restaurantUrl, String courierUrl, Duration connectTimeout, Duration readTimeout) {
    }

    public record Orders(long deliveryFeeMinor) {
    }

    public record Analytics(String timezone) {
    }
}

package kz.damdi.order.config;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;

/** Typed view of the "damdi.*" settings in application.yml (all fed by env vars). */
@ConfigurationProperties(prefix = "damdi")
public record DamdiProperties(Jwt jwt, Services services, Orders orders, Analytics analytics, Accounts accounts) {

    public record Jwt(String secret, String issuer, Duration tokenTtl, Duration serviceTokenTtl) {
    }

    public record Services(String restaurantUrl, String courierUrl, Duration connectTimeout, Duration readTimeout) {
    }

    /**
     * @param maxDeliveryKm straight-line limit from restaurant to drop-off. Straight line (not road distance)
     *                      keeps order creation independent of the routing provider; roads add ~20-40%.
     */
    public record Orders(long deliveryFeeMinor, double maxDeliveryKm) {
    }

    public record Analytics(String timezone) {
    }

    /**
     * Per-account login protection (the gateway also limits attempts per IP).
     *
     * @param maxFailedLogins wrong passwords in a row before the account is locked
     * @param lockDuration    how long the lock lasts; it ends by itself, or with an admin password reset
     */
    public record Accounts(int maxFailedLogins, Duration lockDuration) {
    }
}

package kz.damdi.restaurant.service;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import kz.damdi.restaurant.domain.Restaurant;
import kz.damdi.restaurant.domain.WeeklySchedule;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

/**
 * "Can I order here right now?" = active (admin) AND accepting orders (owner's pause)
 * AND inside today's opening hours, in the platform's time zone (PLATFORM_TIMEZONE).
 * The one place that decides it: the API shows it, and order-service refuses orders with it.
 */
@Component
public class OpenStatus {

    /** opensAt: the next opening when closed by the hours; null when open, paused or inactive. */
    public record Status(boolean openNow, Instant opensAt) {
    }

    private final Clock clock;
    private final ZoneId zone;

    public OpenStatus(Clock clock, @Value("${damdi.timezone}") String zone) {
        this.clock = clock;
        this.zone = ZoneId.of(zone);
    }

    public Status of(Restaurant r) {
        if (!r.isActive() || !r.isAcceptingOrders()) {
            return new Status(false, null);
        }
        LocalDateTime now = LocalDateTime.ofInstant(clock.instant(), zone);
        if (WeeklySchedule.isOpen(r.getOpeningHours(), now)) {
            return new Status(true, null);
        }
        Instant next = WeeklySchedule.nextOpening(r.getOpeningHours(), now)
            .map(t -> t.atZone(zone).toInstant())
            .orElse(null);
        return new Status(false, next);
    }
}

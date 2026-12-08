package kz.damdi.restaurant.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Instant;
import java.time.LocalTime;
import java.time.ZoneOffset;
import java.util.List;
import kz.damdi.restaurant.domain.OpeningHours;
import kz.damdi.restaurant.domain.Restaurant;
import org.junit.jupiter.api.Test;

class OpenStatusTest {

    // Monday 2026-12-07 03:30 UTC = 08:30 in Astana (UTC+5)
    private final OpenStatus status = new OpenStatus(
        Clock.fixed(Instant.parse("2026-12-07T03:30:00Z"), ZoneOffset.UTC), "Asia/Almaty");

    private static Restaurant restaurant(OpeningHours... week) {
        Restaurant r = new Restaurant("R", "C", "A", 51.1, 71.4);
        r.replaceOpeningHours(List.of(week));
        return r;
    }

    @Test
    void hoursAreReadInThePlatformTimeZone() {
        Restaurant r = restaurant(new OpeningHours(DayOfWeek.MONDAY, LocalTime.of(9, 0), LocalTime.of(22, 0)));
        // 08:30 local: closed, opens at 09:00 local = 04:00 UTC
        assertThat(status.of(r)).isEqualTo(new OpenStatus.Status(false, Instant.parse("2026-12-07T04:00:00Z")));
        r.replaceOpeningHours(List.of(new OpeningHours(DayOfWeek.MONDAY, LocalTime.of(8, 0), LocalTime.of(22, 0))));
        assertThat(status.of(r)).isEqualTo(new OpenStatus.Status(true, null));
    }

    @Test
    void pausedOrInactiveIsClosedWithoutAnOpeningTime() {
        Restaurant r = restaurant();
        assertThat(status.of(r).openNow()).isTrue();                  // no hours = always open
        r.setAcceptingOrders(false);
        assertThat(status.of(r)).isEqualTo(new OpenStatus.Status(false, null));
        r.setAcceptingOrders(true);
        r.setActive(false);
        assertThat(status.of(r)).isEqualTo(new OpenStatus.Status(false, null));
    }
}

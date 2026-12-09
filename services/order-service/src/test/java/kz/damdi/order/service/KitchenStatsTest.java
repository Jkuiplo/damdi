package kz.damdi.order.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import kz.damdi.order.domain.OrderStatus;
import kz.damdi.order.service.KitchenStats.Row;
import org.junit.jupiter.api.Test;

class KitchenStatsTest {

    static final ZoneId ASTANA = ZoneId.of("Asia/Almaty");   // UTC+5, the platform zone
    /** 14:00 in Astana on 9 December. */
    static final Instant NOW = Instant.parse("2026-12-09T09:00:00Z");

    @Test
    void todayIsTheCalendarDayInAstanaNotUtc() {
        Instant justAfterLocalMidnight = Instant.parse("2026-12-08T19:30:00Z");   // 00:30 on the 9th in Astana
        Instant justBeforeLocalMidnight = Instant.parse("2026-12-08T18:30:00Z");  // 23:30 on the 8th
        var stats = KitchenStats.compute(List.of(
            placed(justAfterLocalMidnight, OrderStatus.DELIVERED),
            placed(justBeforeLocalMidnight, OrderStatus.DELIVERED)), NOW, ASTANA);

        assertThat(stats.date()).hasToString("2026-12-09");
        assertThat(stats.ordersToday()).isEqualTo(1);
        assertThat(stats.byHour().get(0)).isEqualTo(1);                   // the 00:30 order
        assertThat(stats.byHour().stream().mapToInt(Integer::intValue).sum()).isEqualTo(1);
    }

    @Test
    void prepTimeIsAcceptToReadyCountedOnTheDayItWasReady() {
        Instant accepted = Instant.parse("2026-12-08T18:50:00Z");           // 23:50 yesterday in Astana
        Instant ready = accepted.plus(Duration.ofMinutes(25));             // 00:15 today
        Row overMidnight = new Row(UUID.randomUUID(), OrderStatus.READY, accepted.minusSeconds(60), 20, accepted, ready);
        Row quick = ready(NOW.minus(Duration.ofHours(1)), 20, Duration.ofMinutes(15));

        var stats = KitchenStats.compute(List.of(overMidnight, quick), NOW, ASTANA);

        assertThat(stats.readyToday()).isEqualTo(2);
        assertThat(stats.avgPrepMinutes()).isEqualTo(20.0);                // (25 + 15) / 2
        assertThat(stats.onTimePercent()).isEqualTo(50);                   // 25 > 20 promised, 15 <= 20
    }

    @Test
    void sevenDayAverageIncludesEarlierDaysButNotOlderOnes() {
        Row today = ready(NOW.minus(Duration.ofHours(2)), 20, Duration.ofMinutes(10));
        Row threeDaysAgo = ready(NOW.minus(Duration.ofDays(3)), 20, Duration.ofMinutes(30));
        Row eightDaysAgo = ready(NOW.minus(Duration.ofDays(8)), 20, Duration.ofMinutes(90));

        var stats = KitchenStats.compute(List.of(today, threeDaysAgo, eightDaysAgo), NOW, ASTANA);

        assertThat(stats.avgPrepMinutes()).isEqualTo(10.0);
        assertThat(stats.avgPrepMinutes7Days()).isEqualTo(20.0);
    }

    @Test
    void queueAndLateOrdersAreCountedWhateverDayTheyWerePlaced() {
        Row lateNew = new Row(UUID.randomUUID(), OrderStatus.CREATED, NOW.minus(Duration.ofMinutes(40)), 30, null, null);
        Row cookingInTime = new Row(UUID.randomUUID(), OrderStatus.PREPARING, NOW.minus(Duration.ofMinutes(10)), 30,
            NOW.minus(Duration.ofMinutes(9)), null);
        Row readyLongAgo = new Row(UUID.randomUUID(), OrderStatus.READY, NOW.minus(Duration.ofHours(2)), 30,
            NOW.minus(Duration.ofHours(2)), NOW.minus(Duration.ofMinutes(80)));   // waits for a courier: not "late"
        Row cancelled = placed(NOW.minus(Duration.ofHours(3)), OrderStatus.CANCELLED);

        var stats = KitchenStats.compute(List.of(lateNew, cookingInTime, readyLongAgo, cancelled), NOW, ASTANA);

        assertThat(stats.inQueue()).containsExactly(java.util.Map.entry("CREATED", 1), java.util.Map.entry("ACCEPTED", 0),
            java.util.Map.entry("PREPARING", 1), java.util.Map.entry("READY", 1));
        assertThat(stats.lateNow()).isEqualTo(1);
        assertThat(stats.cancelledToday()).isEqualTo(1);
        assertThat(stats.ordersToday()).isEqualTo(4);
    }

    @Test
    void nothingReadyYetMeansNoAverageRatherThanZero() {
        var stats = KitchenStats.compute(List.of(), NOW, ASTANA);
        assertThat(stats.avgPrepMinutes()).isNull();
        assertThat(stats.avgPrepMinutes7Days()).isNull();
        assertThat(stats.onTimePercent()).isNull();
        assertThat(stats.byHour()).hasSize(24).containsOnly(0);
    }

    @Test
    void theDtoHasNoMoneyFields() {
        assertThat(kz.damdi.order.api.dto.KitchenTodayDto.class.getRecordComponents())
            .extracting(c -> c.getName().toLowerCase())
            .noneMatch(n -> n.contains("minor") || n.contains("total") || n.contains("revenue") || n.contains("price"));
    }

    private static Row placed(Instant at, OrderStatus status) {
        return new Row(UUID.randomUUID(), status, at, 20, null, null);
    }

    /** An order accepted right away and ready after {@code took}, ready at {@code readyAt}. */
    private static Row ready(Instant readyAt, int prepMinutes, Duration took) {
        Instant accepted = readyAt.minus(took);
        return new Row(UUID.randomUUID(), OrderStatus.DELIVERED, accepted, prepMinutes, accepted, readyAt);
    }
}

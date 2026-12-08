package kz.damdi.restaurant.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.DayOfWeek;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.List;
import kz.damdi.restaurant.domain.OpeningHours;
import kz.damdi.restaurant.domain.WeeklySchedule;
import org.junit.jupiter.api.Test;

class WeeklyScheduleTest {

    // 2026-12-07 is a Monday
    private static LocalDateTime mon(String time) { return LocalDateTime.of(2026, 12, 7, 0, 0).with(LocalTime.parse(time)); }
    private static LocalDateTime tue(String time) { return mon(time).plusDays(1); }
    private static LocalDateTime sun(String time) { return mon(time).plusDays(6); }

    private static OpeningHours hours(DayOfWeek day, String opens, String closes) {
        return new OpeningHours(day, LocalTime.parse(opens), LocalTime.parse(closes));
    }

    @Test
    void noHoursMeansAlwaysOpen() {
        assertThat(WeeklySchedule.isOpen(List.of(), mon("03:00"))).isTrue();
        assertThat(WeeklySchedule.nextOpening(List.of(), mon("03:00"))).isEmpty();
    }

    @Test
    void normalDayOpensInclusiveAndClosesExclusive() {
        var week = List.of(hours(DayOfWeek.MONDAY, "10:00", "22:00"));
        assertThat(WeeklySchedule.isOpen(week, mon("09:59"))).isFalse();
        assertThat(WeeklySchedule.isOpen(week, mon("10:00"))).isTrue();
        assertThat(WeeklySchedule.isOpen(week, mon("21:59"))).isTrue();
        assertThat(WeeklySchedule.isOpen(week, mon("22:00"))).isFalse();
        assertThat(WeeklySchedule.isOpen(week, tue("12:00"))).isFalse();     // Tuesday not listed = closed
    }

    @Test
    void pastMidnightBelongsToTheDayItStarted() {
        var week = List.of(hours(DayOfWeek.MONDAY, "18:00", "02:00"));
        assertThat(WeeklySchedule.isOpen(week, mon("17:59"))).isFalse();
        assertThat(WeeklySchedule.isOpen(week, mon("23:30"))).isTrue();
        assertThat(WeeklySchedule.isOpen(week, tue("01:59"))).isTrue();      // Monday's night, on Tuesday
        assertThat(WeeklySchedule.isOpen(week, tue("02:00"))).isFalse();
        assertThat(WeeklySchedule.isOpen(week, mon("01:00"))).isFalse();     // Sunday is not open
    }

    @Test
    void sundayNightRunsIntoMonday() {
        var week = List.of(hours(DayOfWeek.SUNDAY, "20:00", "03:00"));
        assertThat(WeeklySchedule.isOpen(week, sun("22:00"))).isTrue();
        assertThat(WeeklySchedule.isOpen(week, mon("02:00"))).isTrue();
    }

    @Test
    void midnightToMidnightIsTheWholeDay() {
        var week = List.of(hours(DayOfWeek.MONDAY, "00:00", "00:00"));
        assertThat(WeeklySchedule.isOpen(week, mon("00:00"))).isTrue();
        assertThat(WeeklySchedule.isOpen(week, mon("23:59"))).isTrue();
        assertThat(WeeklySchedule.isOpen(week, tue("00:00"))).isFalse();
    }

    @Test
    void nextOpeningIsLaterTodayOrOnTheNextOpenDay() {
        var week = List.of(hours(DayOfWeek.MONDAY, "10:00", "22:00"), hours(DayOfWeek.WEDNESDAY, "11:00", "20:00"));
        assertThat(WeeklySchedule.nextOpening(week, mon("08:00"))).contains(mon("10:00"));
        assertThat(WeeklySchedule.nextOpening(week, mon("23:00"))).contains(mon("11:00").plusDays(2));
        // one week ahead: after Wednesday's opening, the next is Monday again
        assertThat(WeeklySchedule.nextOpening(week, mon("12:00").plusDays(2))).contains(mon("10:00").plusDays(7));
    }
}

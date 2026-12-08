package kz.damdi.restaurant.domain;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

/**
 * Answers "is it open at this local time?" and "when does it open next?" for a week of
 * opening hours. Pure logic, no clock and no time zone: the caller passes the local
 * date-time in the platform's zone. An empty week means "no fixed hours": always open.
 */
public final class WeeklySchedule {

    private WeeklySchedule() {
    }

    public static boolean isOpen(List<OpeningHours> week, LocalDateTime now) {
        if (week.isEmpty()) {
            return true;
        }
        // A period that started today, or one that started yesterday and runs past midnight.
        return week.stream().anyMatch(h -> {
            if (h.getDay() == now.getDayOfWeek()) {
                return !now.toLocalTime().isBefore(h.getOpensAt())
                    && (h.endsNextDay() || now.toLocalTime().isBefore(h.getClosesAt()));
            }
            return h.getDay() == now.getDayOfWeek().minus(1)
                && h.endsNextDay()
                && now.toLocalTime().isBefore(h.getClosesAt());
        });
    }

    /** The next opening strictly after now, within the coming week; empty if there are no hours. */
    public static Optional<LocalDateTime> nextOpening(List<OpeningHours> week, LocalDateTime now) {
        for (int days = 0; days <= 7; days++) {
            LocalDateTime day = now.toLocalDate().plusDays(days).atStartOfDay();
            Optional<LocalDateTime> opening = week.stream()
                .filter(h -> h.getDay() == day.getDayOfWeek())
                .map(h -> day.with(h.getOpensAt()))
                .filter(t -> t.isAfter(now))
                .findFirst();
            if (opening.isPresent()) {
                return opening;
            }
        }
        return Optional.empty();
    }
}

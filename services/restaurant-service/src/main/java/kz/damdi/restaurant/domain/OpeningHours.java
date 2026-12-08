package kz.damdi.restaurant.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.time.DayOfWeek;
import java.time.LocalTime;

/**
 * Opening time of one weekday. closesAt <= opensAt means "closes after midnight", e.g.
 * 18:00-02:00 on Friday is open Friday 18:00 until Saturday 02:00; 00:00-00:00 is the whole day.
 */
@Embeddable
public class OpeningHours {

    @Column(name = "day_of_week")
    private short dayOfWeek;        // 1 = Monday ... 7 = Sunday (ISO, like java.time.DayOfWeek)
    @Column(name = "opens_at")
    private LocalTime opensAt;
    @Column(name = "closes_at")
    private LocalTime closesAt;

    protected OpeningHours() {
        // for JPA
    }

    public OpeningHours(DayOfWeek day, LocalTime opensAt, LocalTime closesAt) {
        this.dayOfWeek = (short) day.getValue();
        this.opensAt = opensAt;
        this.closesAt = closesAt;
    }

    public DayOfWeek getDay() { return DayOfWeek.of(dayOfWeek); }
    public LocalTime getOpensAt() { return opensAt; }
    public LocalTime getClosesAt() { return closesAt; }

    /** Open past midnight (or all day): the period ends on the next calendar day. */
    public boolean endsNextDay() {
        return !closesAt.isAfter(opensAt);
    }
}

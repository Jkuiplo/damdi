package kz.damdi.restaurant.api.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import java.time.DayOfWeek;
import java.time.LocalTime;
import kz.damdi.restaurant.domain.OpeningHours;

/**
 * One open weekday. day: 1 = Monday ... 7 = Sunday. Times are "HH:mm" in the platform's time
 * zone; closes <= opens means it closes after midnight, "00:00"-"00:00" is the whole day.
 */
public record OpeningHoursDto(
    @NotNull @Min(1) @Max(7) Integer day,
    @NotNull @Pattern(regexp = TIME) String opens,
    @NotNull @Pattern(regexp = TIME) String closes) {

    static final String TIME = "([01][0-9]|2[0-3]):[0-5][0-9]";

    public static OpeningHoursDto from(OpeningHours h) {
        return new OpeningHoursDto(h.getDay().getValue(), h.getOpensAt().toString(), h.getClosesAt().toString());
    }

    public OpeningHours toDomain() {
        return new OpeningHours(DayOfWeek.of(day), LocalTime.parse(opens), LocalTime.parse(closes));
    }
}

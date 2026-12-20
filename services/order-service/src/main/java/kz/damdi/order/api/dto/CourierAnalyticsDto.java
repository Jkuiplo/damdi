package kz.damdi.order.api.dto;

import java.time.LocalDate;
import java.util.List;

public record CourierAnalyticsDto(LocalDate from, LocalDate to, long delivered, long earningsMinor,
                                  long averageMinor, List<Day> daily) {
    public record Day(LocalDate day, long delivered, long earningsMinor) {}
}

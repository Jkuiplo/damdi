package kz.damdi.order.service;

import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Collections;
import java.util.EnumMap;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.function.Predicate;
import kz.damdi.order.api.dto.KitchenTodayDto;
import kz.damdi.order.domain.OrderStatus;

/**
 * The kitchen's "today" numbers, from one row per order. Plain Java (no Spring, no database), so
 * the definitions are easy to read and to test:
 * <ul>
 *   <li>today = the calendar day in the platform time zone (Astana), not UTC;</li>
 *   <li>preparation time = Accept → Ready (what the guest waits for once the kitchen said yes),
 *       counted on the day the order became ready; admin overrides do not count;</li>
 *   <li>on time = ready within the restaurant's promised prep minutes after Accept;</li>
 *   <li>late now = not ready yet and past "placed + prep minutes" (the kitchen screen's rule).</li>
 * </ul>
 * No money anywhere: staff must not see it.
 */
public final class KitchenStats {

    /** acceptedAt / readyAt: first time the kitchen moved it there; null if not (yet). */
    public record Row(UUID orderId, OrderStatus status, Instant createdAt, int prepMinutes, Instant acceptedAt,
                      Instant readyAt) {
    }

    private static final List<OrderStatus> QUEUE =
        List.of(OrderStatus.CREATED, OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY);
    private static final List<OrderStatus> NOT_READY_YET =
        List.of(OrderStatus.CREATED, OrderStatus.ACCEPTED, OrderStatus.PREPARING);

    private KitchenStats() {
    }

    /** First instant of the 7-day window (today and the 6 days before) that the rows must cover. */
    public static Instant windowStart(Instant now, ZoneId zone) {
        return LocalDate.ofInstant(now, zone).minusDays(6).atStartOfDay(zone).toInstant();
    }

    public static KitchenTodayDto compute(List<Row> rows, Instant now, ZoneId zone) {
        LocalDate today = LocalDate.ofInstant(now, zone);
        Predicate<Instant> isToday = t -> t != null && LocalDate.ofInstant(t, zone).equals(today);
        Instant weekStart = windowStart(now, zone);

        List<Integer> byHour = new ArrayList<>(Collections.nCopies(24, 0));
        Map<OrderStatus, Integer> queue = new EnumMap<>(OrderStatus.class);
        QUEUE.forEach(s -> queue.put(s, 0));
        int ordersToday = 0;
        int cancelledToday = 0;
        int lateNow = 0;
        List<Row> readyToday = new ArrayList<>();
        List<Row> readyThisWeek = new ArrayList<>();

        for (Row r : rows) {
            if (isToday.test(r.createdAt())) {
                ordersToday++;
                int hour = r.createdAt().atZone(zone).getHour();
                byHour.set(hour, byHour.get(hour) + 1);
                if (r.status() == OrderStatus.CANCELLED) {
                    cancelledToday++;
                }
            }
            if (queue.containsKey(r.status())) {
                queue.merge(r.status(), 1, Integer::sum);
            }
            if (NOT_READY_YET.contains(r.status())
                && r.createdAt().plus(Duration.ofMinutes(r.prepMinutes())).isBefore(now)) {
                lateNow++;
            }
            if (r.acceptedAt() != null && r.readyAt() != null && !r.readyAt().isBefore(weekStart)) {
                readyThisWeek.add(r);
                if (isToday.test(r.readyAt())) {
                    readyToday.add(r);
                }
            }
        }

        Integer onTime = null;
        if (!readyToday.isEmpty()) {
            long inTime = readyToday.stream()
                .filter(r -> prepTime(r).compareTo(Duration.ofMinutes(r.prepMinutes())) <= 0).count();
            onTime = (int) Math.round(100.0 * inTime / readyToday.size());
        }
        Map<String, Integer> inQueue = new LinkedHashMap<>();
        queue.forEach((s, n) -> inQueue.put(s.name(), n));
        return new KitchenTodayDto(today, zone.getId(), ordersToday, inQueue, readyToday.size(), cancelledToday,
            averageMinutes(readyToday), averageMinutes(readyThisWeek), onTime, lateNow, byHour);
    }

    private static Duration prepTime(Row r) {
        return Duration.between(r.acceptedAt(), r.readyAt());
    }

    /** One decimal, null when there is nothing to average. */
    private static Double averageMinutes(List<Row> rows) {
        if (rows.isEmpty()) {
            return null;
        }
        double seconds = rows.stream().mapToLong(r -> prepTime(r).toSeconds()).average().orElse(0);
        return Math.round(seconds / 60.0 * 10) / 10.0;
    }
}

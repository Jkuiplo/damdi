package kz.damdi.order.api.dto;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

/**
 * The kitchen's day at a glance (see KitchenStats for the exact definitions). No money fields on
 * purpose: staff see it. Averages and onTimePercent are null when no order was ready yet.
 *
 * @param inQueue  open orders now, by status: CREATED, ACCEPTED, PREPARING, READY
 * @param byHour   24 numbers: orders placed today per hour (in {@code timezone})
 */
public record KitchenTodayDto(LocalDate date, String timezone, int ordersToday, Map<String, Integer> inQueue,
                              int readyToday, int cancelledToday, Double avgPrepMinutes, Double avgPrepMinutes7Days,
                              Integer onTimePercent, int lateNow, List<Integer> byHour) {
}

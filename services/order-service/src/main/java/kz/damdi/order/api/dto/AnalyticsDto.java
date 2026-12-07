package kz.damdi.order.api.dto;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * Numbers for the owner (one restaurant) and admin (whole platform) dashboards.
 * revenueMinor = food revenue of DELIVERED orders (delivery fees excluded),
 * averageOrderValueMinor = revenue / delivered orders.
 */
public record AnalyticsDto(
    LocalDate from, LocalDate to,
    long ordersTotal, long ordersDelivered, long ordersCancelled,
    long revenueMinor, long averageOrderValueMinor, long deliveryFeesMinor,
    List<Day> daily, List<TopItem> topItems, List<RestaurantRow> restaurants) {

    public record Day(LocalDate day, long orders, long delivered, long revenueMinor) {
    }

    public record TopItem(UUID menuItemId, String name, long quantity, long revenueMinor) {
    }

    /** Filled only for the platform view. */
    public record RestaurantRow(UUID restaurantId, String name, long orders, long revenueMinor) {
    }
}

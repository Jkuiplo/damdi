package kz.damdi.order.service;

import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.dto.AnalyticsDto;
import kz.damdi.order.api.dto.CourierAnalyticsDto;
import kz.damdi.order.config.DamdiProperties;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Dashboard numbers, computed with plain SQL aggregates (easier to read and
 * check than JPA for this). "Revenue" counts DELIVERED orders only.
 * Days are calendar days in the configured time zone (ANALYTICS_TIMEZONE).
 */
@Service
public class AnalyticsService {

    private static final int MAX_RANGE_DAYS = 366;

    private final JdbcClient jdbc;
    private final ZoneId zone;

    public AnalyticsService(JdbcClient jdbc, DamdiProperties props) {
        this.jdbc = jdbc;
        this.zone = ZoneId.of(props.analytics().timezone());
    }

    @Transactional(readOnly = true)
    public CourierAnalyticsDto courier(UUID courierId, int days) {
        if (courierId == null) throw ApiException.forbidden("Courier profile required");
        if (days < 1 || days > MAX_RANGE_DAYS) throw ApiException.badRequest("Invalid date range");
        LocalDate today = LocalDate.now(zone);
        LocalDate start = today.minusDays(days - 1L);
        // Count each completed delivery once, in the local day of its final delivery event.
        var byDay = new HashMap<LocalDate, CourierAnalyticsDto.Day>();
        jdbc.sql("""
                SELECT (h.finished AT TIME ZONE :tz)::date AS day, count(*) AS delivered,
                       sum(coalesce(o.courier_earnings_minor, o.delivery_fee_minor)) AS earnings
                FROM orders o
                CROSS JOIN LATERAL (
                    SELECT max(changed_at) AS finished FROM order_status_history
                    WHERE order_id=o.id AND to_status='DELIVERED'
                ) h
                WHERE o.courier_id=:id AND o.status='DELIVERED'
                  AND h.finished >= :start AND h.finished < :end
                GROUP BY 1
                """)
            .param("id", courierId).param("tz", zone.getId())
            .param("start", Timestamp.from(start.atStartOfDay(zone).toInstant()))
            .param("end", Timestamp.from(today.plusDays(1).atStartOfDay(zone).toInstant()))
            .query((rs, n) -> new CourierAnalyticsDto.Day(rs.getObject("day", LocalDate.class),
                rs.getLong("delivered"), rs.getLong("earnings")))
            .list().forEach(d -> byDay.put(d.day(), d));
        var daily = start.datesUntil(today.plusDays(1))
            .map(d -> byDay.getOrDefault(d, new CourierAnalyticsDto.Day(d, 0, 0))).toList();
        long count = daily.stream().mapToLong(CourierAnalyticsDto.Day::delivered).sum();
        long fees = daily.stream().mapToLong(CourierAnalyticsDto.Day::earningsMinor).sum();
        return new CourierAnalyticsDto(start, today, count, fees, count == 0 ? 0 : Math.round((double) fees / count), daily);
    }

    /** restaurantId == null means the whole platform. */
    @Transactional(readOnly = true)
    public AnalyticsDto compute(UUID restaurantId, LocalDate from, LocalDate to) {
        LocalDate today = LocalDate.now(zone);
        LocalDate end = to != null ? to : today;
        LocalDate start = from != null ? from : end.minusDays(29);
        if (start.isAfter(end) || start.plusDays(MAX_RANGE_DAYS).isBefore(end)) {
            throw ApiException.badRequest("Invalid date range (max " + MAX_RANGE_DAYS + " days)");
        }
        // [start 00:00, end+1 00:00) in the business time zone
        Timestamp fromTs = Timestamp.from(start.atStartOfDay(zone).toInstant());
        Timestamp toTs = Timestamp.from(end.plusDays(1).atStartOfDay(zone).toInstant());

        // The only dynamic SQL is this fixed fragment; values are always bound parameters.
        String scope = restaurantId == null ? "" : " AND o.restaurant_id = :rid";
        Map<String, Object> params = new HashMap<>();
        params.put("from", fromTs);
        params.put("to", toTs);
        params.put("tz", zone.getId());
        if (restaurantId != null) {
            params.put("rid", restaurantId);
        }

        Totals totals = jdbc.sql("""
                SELECT count(*)                                                        AS orders_total,
                       count(*) FILTER (WHERE o.status = 'DELIVERED')                  AS delivered,
                       count(*) FILTER (WHERE o.status = 'CANCELLED')                  AS cancelled,
                       coalesce(sum(o.items_total_minor)  FILTER (WHERE o.status = 'DELIVERED'), 0) AS revenue,
                       coalesce(sum(o.delivery_fee_minor) FILTER (WHERE o.status = 'DELIVERED'), 0) AS fees
                FROM orders o
                WHERE o.created_at >= :from AND o.created_at < :to""" + scope)
            .params(params)
            .query((rs, n) -> new Totals(rs.getLong("orders_total"), rs.getLong("delivered"),
                rs.getLong("cancelled"), rs.getLong("revenue"), rs.getLong("fees")))
            .single();

        Map<LocalDate, AnalyticsDto.Day> byDay = new HashMap<>();
        jdbc.sql("""
                SELECT (o.created_at AT TIME ZONE :tz)::date                           AS day,
                       count(*)                                                        AS orders,
                       count(*) FILTER (WHERE o.status = 'DELIVERED')                  AS delivered,
                       coalesce(sum(o.items_total_minor) FILTER (WHERE o.status = 'DELIVERED'), 0) AS revenue
                FROM orders o
                WHERE o.created_at >= :from AND o.created_at < :to""" + scope + """

                GROUP BY 1""")
            .params(params)
            .query((rs, n) -> new AnalyticsDto.Day(rs.getObject("day", LocalDate.class), rs.getLong("orders"),
                rs.getLong("delivered"), rs.getLong("revenue")))
            .list()
            .forEach(d -> byDay.put(d.day(), d));
        // Fill days without orders with zeros so charts have no gaps.
        List<AnalyticsDto.Day> daily = new ArrayList<>();
        for (LocalDate d = start; !d.isAfter(end); d = d.plusDays(1)) {
            daily.add(byDay.getOrDefault(d, new AnalyticsDto.Day(d, 0, 0, 0)));
        }

        List<AnalyticsDto.TopItem> topItems = jdbc.sql("""
                SELECT i.menu_item_id, max(i.name) AS name,
                       sum(i.quantity) AS qty, sum(i.quantity * i.unit_price_minor) AS revenue
                FROM order_items i
                JOIN orders o ON o.id = i.order_id
                WHERE o.status = 'DELIVERED' AND o.created_at >= :from AND o.created_at < :to""" + scope + """

                GROUP BY i.menu_item_id
                ORDER BY qty DESC, revenue DESC
                LIMIT 5""")
            .params(params)
            .query((rs, n) -> new AnalyticsDto.TopItem(rs.getObject("menu_item_id", UUID.class),
                rs.getString("name"), rs.getLong("qty"), rs.getLong("revenue")))
            .list();

        List<AnalyticsDto.RestaurantRow> restaurants = restaurantId != null ? List.of() : jdbc.sql("""
                SELECT o.restaurant_id, max(o.restaurant_name) AS name, count(*) AS orders,
                       coalesce(sum(o.items_total_minor) FILTER (WHERE o.status = 'DELIVERED'), 0) AS revenue
                FROM orders o
                WHERE o.created_at >= :from AND o.created_at < :to
                GROUP BY o.restaurant_id
                ORDER BY revenue DESC""")
            .params(params)
            .query((rs, n) -> new AnalyticsDto.RestaurantRow(rs.getObject("restaurant_id", UUID.class),
                rs.getString("name"), rs.getLong("orders"), rs.getLong("revenue")))
            .list();

        long aov = totals.delivered == 0 ? 0 : totals.revenue / totals.delivered;
        return new AnalyticsDto(start, end, totals.ordersTotal, totals.delivered, totals.cancelled,
            totals.revenue, aov, totals.fees, daily, topItems, restaurants);
    }

    /** Live counts of open orders per status, for the admin dashboard. */
    @Transactional(readOnly = true)
    public Map<String, Long> activeByStatus() {
        Map<String, Long> result = new HashMap<>();
        jdbc.sql("SELECT status, count(*) AS n FROM orders WHERE status NOT IN ('DELIVERED', 'CANCELLED') GROUP BY status")
            .query((rs, n) -> Map.entry(rs.getString("status"), rs.getLong("n")))
            .list()
            .forEach(e -> result.put(e.getKey(), e.getValue()));
        return result;
    }

    private record Totals(long ordersTotal, long delivered, long cancelled, long revenue, long fees) {
    }
}

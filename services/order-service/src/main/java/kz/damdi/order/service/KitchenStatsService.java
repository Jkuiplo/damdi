package kz.damdi.order.service;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.dto.KitchenTodayDto;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.config.DamdiProperties;
import kz.damdi.order.domain.OrderStatus;
import kz.damdi.order.domain.Roles;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Loads one row per relevant order (SQL) and lets {@link KitchenStats} do the counting. */
@Service
public class KitchenStatsService {

    private final JdbcClient jdbc;
    private final ZoneId zone;
    private final Clock clock;

    public KitchenStatsService(JdbcClient jdbc, DamdiProperties props, Clock clock) {
        this.jdbc = jdbc;
        this.zone = ZoneId.of(props.analytics().timezone());
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public KitchenTodayDto today(UUID restaurantId, CurrentUser user) {
        if (!user.is(Roles.ADMIN) && !restaurantId.equals(user.restaurantId())) {
            throw ApiException.forbidden("You can only see your own restaurant's numbers");
        }
        Instant now = clock.instant();
        // A day of margin: an order accepted late yesterday may have become ready today.
        Instant since = KitchenStats.windowStart(now, zone).minusSeconds(24 * 3600);
        List<KitchenStats.Row> rows = jdbc.sql("""
                SELECT o.id, o.status, o.created_at, o.prep_minutes,
                       min(h.changed_at) FILTER (WHERE h.to_status = 'ACCEPTED' AND NOT h.forced) AS accepted_at,
                       min(h.changed_at) FILTER (WHERE h.to_status = 'READY' AND NOT h.forced)    AS ready_at
                FROM orders o
                LEFT JOIN order_status_history h ON h.order_id = o.id
                WHERE o.restaurant_id = :rid
                  AND (o.created_at >= :since OR o.status IN ('CREATED', 'ACCEPTED', 'PREPARING', 'READY'))
                GROUP BY o.id""")
            .param("rid", restaurantId)
            .param("since", Timestamp.from(since))
            .query((rs, n) -> new KitchenStats.Row(rs.getObject("id", UUID.class),
                OrderStatus.valueOf(rs.getString("status")), rs.getTimestamp("created_at").toInstant(),
                rs.getInt("prep_minutes"), instant(rs.getTimestamp("accepted_at")),
                instant(rs.getTimestamp("ready_at"))))
            .list();
        return KitchenStats.compute(rows, now, zone);
    }

    private static Instant instant(Timestamp t) {
        return t == null ? null : t.toInstant();
    }
}

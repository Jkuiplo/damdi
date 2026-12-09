package kz.damdi.order.repository;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/** The dish_ratings table (plain SQL: three small statements). */
@Repository
public class DishRatings {

    /** A dish's totals over all its ratings. */
    public record Totals(int count, BigDecimal average) {
    }

    private final JdbcClient jdbc;

    public DishRatings(JdbcClient jdbc) {
        this.jdbc = jdbc;
    }

    /** menuItemId -> stars, for the dishes of this order that were rated. */
    public Map<UUID, Integer> forOrder(UUID orderId) {
        return jdbc.sql("SELECT menu_item_id, stars FROM dish_ratings WHERE order_id = ?")
            .param(orderId)
            .query((rs, n) -> Map.entry(rs.getObject(1, UUID.class), rs.getInt(2)))
            .list().stream()
            .collect(Collectors.toMap(Map.Entry::getKey, Map.Entry::getValue));
    }

    /** Throws DuplicateKeyException if this dish of this order was already rated. */
    public void insert(UUID orderId, UUID menuItemId, UUID customerId, UUID restaurantId, int stars, Instant now) {
        jdbc.sql("""
                INSERT INTO dish_ratings (order_id, menu_item_id, customer_id, restaurant_id, stars, created_at)
                VALUES (?, ?, ?, ?, ?, ?)""")
            .params(orderId, menuItemId, customerId, restaurantId, stars, java.sql.Timestamp.from(now))
            .update();
    }

    public Totals totals(UUID menuItemId) {
        return jdbc.sql("SELECT count(*), round(avg(stars), 2) FROM dish_ratings WHERE menu_item_id = ?")
            .param(menuItemId)
            .query((rs, n) -> new Totals(rs.getInt(1), rs.getBigDecimal(2)))
            .single();
    }
}

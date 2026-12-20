package kz.damdi.courier.repository;

import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Repository;

/**
 * The dispatches and offers tables, in plain SQL on purpose: the locking (FOR UPDATE,
 * SKIP LOCKED) and the conditional updates are the point of this code and should be visible.
 *
 * Locking rule (no deadlocks): every change to an order's offers first locks its dispatch row
 * ({@link #lock}, or {@link #lockDue} in the expiry job). So for one order, only one request or
 * job run at a time changes offers, on any replica.
 */
@Repository
public class DispatchStore {

    public record Dispatch(UUID orderId, String status, UUID restaurantId, UUID customerId, String restaurantName,
                           String restaurantAddress, double pickupLat, double pickupLng, String dropoffAddress,
                           double dropoffLat, double dropoffLng, long cashToCollectMinor, Instant createdAt,
                           Instant updatedAt) {
    }

    public record Offer(UUID id, UUID orderId, UUID courierId, String status, double distanceKm, Instant createdAt,
                        Instant expiresAt, Instant answeredAt) {
    }

    public record Candidate(UUID courierId, double distanceKm) {
    }

    private static final String ELIGIBLE = """
                FROM couriers c
                JOIN courier_locations l ON l.courier_id = c.id
                WHERE c.active AND c.available AND l.updated_at >= :freshSince
                  AND NOT EXISTS (SELECT 1 FROM assignments a
                                  WHERE a.courier_id = c.id AND a.released_at IS NULL AND a.finished_at IS NULL)
                  AND NOT EXISTS (SELECT 1 FROM offers o
                                  WHERE o.courier_id = c.id
                                    AND (o.status = 'PENDING'
                                         OR (o.order_id = :orderId AND o.status IN ('DECLINED', 'EXPIRED'))))
                  AND NOT EXISTS (SELECT 1 FROM assignments a
                                  WHERE a.order_id = :orderId AND a.courier_id = c.id AND a.release_reason = 'GIVEN_BACK')
                """;

    private final JdbcClient db;

    public DispatchStore(JdbcClient db) {
        this.db = db;
    }

    // ---- dispatches ----

    /** First time we hear about the order. Returns false if it was already known. */
    public boolean insertIfAbsent(Dispatch d) {
        return db.sql("""
                INSERT INTO dispatches (order_id, status, restaurant_id, customer_id, restaurant_name,
                    restaurant_address, pickup_lat, pickup_lng, dropoff_address, dropoff_lat, dropoff_lng,
                    cash_to_collect_minor, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (order_id) DO NOTHING
                """)
            .params(d.orderId(), d.status(), d.restaurantId(), d.customerId(), d.restaurantName(),
                d.restaurantAddress(), d.pickupLat(), d.pickupLng(), d.dropoffAddress(), d.dropoffLat(),
                d.dropoffLng(), d.cashToCollectMinor(), ts(d.createdAt()), ts(d.updatedAt()))
            .update() == 1;
    }

    /** Locks the order's dispatch row until the transaction ends (waits if someone else holds it). */
    public Optional<Dispatch> lock(UUID orderId) {
        return db.sql("SELECT * FROM dispatches WHERE order_id = ? FOR UPDATE").param(orderId)
            .query(DispatchStore::dispatch).optional();
    }

    public Optional<Dispatch> find(UUID orderId) {
        return db.sql("SELECT * FROM dispatches WHERE order_id = ?").param(orderId)
            .query(DispatchStore::dispatch).optional();
    }

    public void setStatus(UUID orderId, String status, Instant now) {
        db.sql("UPDATE dispatches SET status = ?, updated_at = ? WHERE order_id = ?")
            .params(status, ts(now), orderId).update();
    }

    /**
     * The expiry job's work list: orders being offered whose open offer has run out (or that have
     * none). SKIP LOCKED: rows another replica (or a courier's request) is working on are skipped,
     * not waited for, so two replicas never process the same order, and the job never blocks.
     */
    public List<UUID> lockDue(Instant now, Instant freshSince, int limit) {
        return db.sql("""
                SELECT d.order_id FROM dispatches d
                WHERE (d.status = 'OFFERING' OR (d.status = 'NOBODY_ACCEPTED' AND EXISTS (SELECT 1 %s)))
                  AND NOT EXISTS (SELECT 1 FROM offers o
                                  WHERE o.order_id = d.order_id AND o.status = 'PENDING' AND o.expires_at > :now)
                ORDER BY d.updated_at
                LIMIT :limit
                FOR UPDATE OF d SKIP LOCKED
                """.formatted(ELIGIBLE.replace(":orderId", "d.order_id")))
            .param("now", ts(now)).param("freshSince", ts(freshSince)).param("limit", limit)
            .query((rs, n) -> rs.getObject(1, UUID.class)).list();
    }

    /** Does the order have an open offer that has not run out? (A fresh statement: sees the latest commits.) */
    public boolean hasOpenOffer(UUID orderId, Instant now) {
        return db.sql("SELECT EXISTS (SELECT 1 FROM offers WHERE order_id = ? AND status = 'PENDING' AND expires_at > ?)")
            .params(orderId, ts(now)).query(Boolean.class).single();
    }

    public void recordPresence(UUID courierId, Instant now) {
        db.sql("UPDATE couriers SET last_seen_at = ? WHERE id = ? AND available AND last_seen_at < ?")
            .params(ts(now), courierId, ts(now.minusSeconds(30))).update();
    }

    public void endIdleShifts(Instant cutoff) {
        db.sql("""
                UPDATE couriers c SET available = false
                WHERE available AND last_seen_at < ?
                AND NOT EXISTS (SELECT 1 FROM assignments a WHERE a.courier_id = c.id
                                AND a.released_at IS NULL AND a.finished_at IS NULL)
                """).param(ts(cutoff)).update();
    }

    public List<Dispatch> withStatus(String status) {
        return db.sql("SELECT * FROM dispatches WHERE status = ? ORDER BY updated_at").param(status)
            .query(DispatchStore::dispatch).list();
    }

    // ---- offers ----

    /**
     * The nearest couriers who may get an offer for this order, nearest first: active, online, with
     * a fresh position, not delivering, without an open offer, and who did not already say no to
     * this order (declined, let it expire, or gave it back). Straight-line distance to the restaurant.
     */
    public List<Candidate> candidates(UUID orderId, double lat, double lng, Instant freshSince, int limit) {
        return db.sql("""
                SELECT c.id AS courier_id,
                       6371 * 2 * asin(least(1, sqrt(
                           power(sin(radians(l.lat - :lat) / 2), 2)
                         + cos(radians(:lat)) * cos(radians(l.lat)) * power(sin(radians(l.lng - :lng) / 2), 2)
                       ))) AS distance_km
                %s
                ORDER BY distance_km, c.id
                LIMIT :limit
                """.formatted(ELIGIBLE))
            .param("lat", lat).param("lng", lng).param("freshSince", ts(freshSince))
            .param("orderId", orderId).param("limit", limit)
            .query((rs, n) -> new Candidate(rs.getObject("courier_id", UUID.class), rs.getDouble("distance_km")))
            .list();
    }

    /**
     * Returns false (and inserts nothing) if the courier or the order already has an open offer:
     * the partial unique indexes decide, so this is safe even with two replicas at the same moment.
     */
    public boolean insertOffer(Offer o) {
        return db.sql("""
                INSERT INTO offers (id, order_id, courier_id, status, distance_km, created_at, expires_at)
                VALUES (?, ?, ?, 'PENDING', ?, ?, ?)
                ON CONFLICT DO NOTHING
                """)
            .params(o.id(), o.orderId(), o.courierId(), o.distanceKm(), ts(o.createdAt()), ts(o.expiresAt()))
            .update() == 1;
    }

    public Optional<Offer> findOffer(UUID offerId) {
        return db.sql("SELECT * FROM offers WHERE id = ?").param(offerId).query(DispatchStore::offer).optional();
    }

    /** The courier's open offer, if any (still within its time). */
    public Optional<Offer> openOfferFor(UUID courierId, Instant now) {
        return db.sql("SELECT * FROM offers WHERE courier_id = ? AND status = 'PENDING' AND expires_at > ?")
            .params(courierId, ts(now)).query(DispatchStore::offer).optional();
    }

    /**
     * The courier answers. Conditional: only an open offer of this courier that has not run out.
     * Returns false if it was already answered, withdrawn or expired (then the caller says 409).
     */
    public boolean answer(UUID offerId, UUID courierId, String status, Instant now) {
        return db.sql("""
                UPDATE offers SET status = ?, answered_at = ?
                WHERE id = ? AND courier_id = ? AND status = 'PENDING' AND expires_at > ?
                """)
            .params(status, ts(now), offerId, courierId, ts(now)).update() == 1;
    }

    /** Closes the order's open offer that ran out. */
    public int expire(UUID orderId, Instant now) {
        return db.sql("UPDATE offers SET status = 'EXPIRED', answered_at = ? WHERE order_id = ? AND status = 'PENDING' "
                + "AND expires_at <= ?")
            .params(ts(now), orderId, ts(now)).update();
    }

    /** The order went to someone else (taken from the list, reassigned) or is cancelled. */
    public int withdraw(UUID orderId, Instant now) {
        return db.sql("UPDATE offers SET status = 'WITHDRAWN', answered_at = ? WHERE order_id = ? AND status = 'PENDING'")
            .params(ts(now), orderId).update();
    }

    public List<Offer> offersFor(UUID orderId) {
        return db.sql("SELECT * FROM offers WHERE order_id = ? ORDER BY created_at").param(orderId)
            .query(DispatchStore::offer).list();
    }

    // ---- mapping ----

    private static Timestamp ts(Instant i) {
        return i == null ? null : Timestamp.from(i);
    }

    private static Instant instant(ResultSet rs, String column) throws SQLException {
        Timestamp t = rs.getTimestamp(column);
        return t == null ? null : t.toInstant();
    }

    private static Dispatch dispatch(ResultSet rs, int n) throws SQLException {
        return new Dispatch(rs.getObject("order_id", UUID.class), rs.getString("status"),
            rs.getObject("restaurant_id", UUID.class), rs.getObject("customer_id", UUID.class),
            rs.getString("restaurant_name"), rs.getString("restaurant_address"), rs.getDouble("pickup_lat"),
            rs.getDouble("pickup_lng"), rs.getString("dropoff_address"), rs.getDouble("dropoff_lat"),
            rs.getDouble("dropoff_lng"), rs.getLong("cash_to_collect_minor"), instant(rs, "created_at"),
            instant(rs, "updated_at"));
    }

    private static Offer offer(ResultSet rs, int n) throws SQLException {
        return new Offer(rs.getObject("id", UUID.class), rs.getObject("order_id", UUID.class),
            rs.getObject("courier_id", UUID.class), rs.getString("status"), rs.getDouble("distance_km"),
            instant(rs, "created_at"), instant(rs, "expires_at"), instant(rs, "answered_at"));
    }
}

package kz.damdi.courier.routing;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.List;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Calls the configured provider and, if it fails, falls back to a straight line
 * with an estimated duration, flagged approximate=true. A demo (or a courier)
 * should never be left without a map because a third-party API is down.
 */
public class RoutingService {

    private static final Logger log = LoggerFactory.getLogger(RoutingService.class);
    /** Assumed average city speed for the fallback estimate: 25 km/h. */
    static final double FALLBACK_SPEED_MPS = 25_000.0 / 3600.0;
    private static final double EARTH_RADIUS_M = 6_371_000;

    private record Leg(double fromLat, double fromLng, double toLat, double toLng) {}
    private record Cached(Route route, long storedAt) {}
    private final LinkedHashMap<Leg, Cached> recent = new LinkedHashMap<>();
    private final RoutingProvider provider;

    public RoutingService(RoutingProvider provider) {
        this.provider = provider;
    }

    public Route route(double fromLat, double fromLng, double toLat, double toLng) {
        Leg leg = new Leg(fromLat, fromLng, toLat, toLng);
        synchronized (recent) {
            Cached cached = recent.get(leg);
            if (cached != null && System.nanoTime() - cached.storedAt() < Duration.ofMinutes(5).toNanos()) {
                return cached.route();
            }
        }
        try {
            Route route = provider.route(fromLat, fromLng, toLat, toLng);
            synchronized (recent) {
                recent.putLast(leg, new Cached(route, System.nanoTime()));
                if (recent.size() > 128) recent.pollFirstEntry();
            }
            return route;
        } catch (RuntimeException e) {
            // WARN, not ERROR: we still answer, and the cause is outside our system.
            log.warn("Routing provider {} failed, using straight line: {}", provider.name(), rootCause(e));
            return straightLine(fromLat, fromLng, toLat, toLng);
        }
    }

    private static String rootCause(Throwable e) {
        Throwable root = e;
        while (root.getCause() != null && root.getCause() != root) {
            root = root.getCause();
        }
        return root == e ? String.valueOf(e.getMessage()) : e.getMessage() + " <- " + root;
    }

    static Route straightLine(double fromLat, double fromLng, double toLat, double toLng) {
        double meters = haversineMeters(fromLat, fromLng, toLat, toLng);
        return new Route(meters, meters / FALLBACK_SPEED_MPS,
            List.of(new double[] {fromLng, fromLat}, new double[] {toLng, toLat}), "straight-line", true);
    }

    /** Great-circle distance between two points. */
    static double haversineMeters(double lat1, double lng1, double lat2, double lng2) {
        double dLat = Math.toRadians(lat2 - lat1);
        double dLng = Math.toRadians(lng2 - lng1);
        double a = Math.sin(dLat / 2) * Math.sin(dLat / 2)
            + Math.cos(Math.toRadians(lat1)) * Math.cos(Math.toRadians(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
        return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(a));
    }
}

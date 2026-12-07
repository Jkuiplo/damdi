package kz.damdi.courier.routing;

import java.util.List;
import java.util.Locale;
import org.springframework.web.client.RestClient;

/**
 * OSRM (Open Source Routing Machine). Default because it needs no API key.
 * The public demo server is for light use only; for production run your own
 * OSRM or switch to 2GIS (see docs/architecture.md).
 */
public class OsrmRoutingProvider implements RoutingProvider {

    private final RestClient http;

    public OsrmRoutingProvider(RestClient http) {
        this.http = http;
    }

    record Response(String code, List<OsrmRoute> routes) {
    }

    record OsrmRoute(double distance, double duration, Geometry geometry) {
    }

    record Geometry(String type, List<double[]> coordinates) {
    }

    @Override
    public String name() {
        return "osrm";
    }

    @Override
    public Route route(double fromLat, double fromLng, double toLat, double toLng) {
        // OSRM wants lng,lat order; Locale.ROOT keeps the decimal point a dot.
        String coords = String.format(Locale.ROOT, "%.6f,%.6f;%.6f,%.6f", fromLng, fromLat, toLng, toLat);
        Response r = http.get()
            .uri("/route/v1/driving/{coords}?overview=full&geometries=geojson", coords)
            .retrieve()
            .body(Response.class);
        if (r == null || !"Ok".equals(r.code()) || r.routes() == null || r.routes().isEmpty()) {
            throw new IllegalStateException("OSRM returned no route: " + (r == null ? "empty body" : r.code()));
        }
        OsrmRoute best = r.routes().getFirst();
        return new Route(best.distance(), best.duration(), best.geometry().coordinates(), name(), false);
    }
}

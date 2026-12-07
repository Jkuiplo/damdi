package kz.damdi.courier.routing;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import org.springframework.web.client.RestClient;

/**
 * 2GIS Routing API (needs TWOGIS_API_KEY). The route geometry comes as WKT
 * "LINESTRING(lon lat, lon lat, ...)" fragments, one per maneuver, which we join.
 * The key stays on the server: the browser only ever calls our /api/routes.
 */
public class TwoGisRoutingProvider implements RoutingProvider {

    private final RestClient http;
    private final String apiKey;

    public TwoGisRoutingProvider(RestClient http, String apiKey) {
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalStateException("ROUTING_PROVIDER=2gis needs TWOGIS_API_KEY");
        }
        this.http = http;
        this.apiKey = apiKey;
    }

    record Response(String status, List<Result> result) {
    }

    record Result(@JsonProperty("total_distance") double totalDistance,
                  @JsonProperty("total_duration") double totalDuration,
                  List<Maneuver> maneuvers) {
    }

    record Maneuver(@JsonProperty("outcoming_path") Path outcomingPath) {
    }

    record Path(List<Selection> geometry) {
    }

    record Selection(String selection) {
    }

    @Override
    public String name() {
        return "2gis";
    }

    @Override
    public Route route(double fromLat, double fromLng, double toLat, double toLng) {
        Map<String, Object> body = Map.of(
            "points", List.of(
                Map.of("type", "stop", "lon", fromLng, "lat", fromLat),
                Map.of("type", "stop", "lon", toLng, "lat", toLat)),
            "transport", "driving",
            "route_mode", "fastest",
            "output", "detailed");
        Response r = http.post()
            .uri("/routing/7.0.0/global?key={key}", apiKey)
            .body(body)
            .retrieve()
            .body(Response.class);
        if (r == null || r.result() == null || r.result().isEmpty()) {
            throw new IllegalStateException("2GIS returned no route: " + (r == null ? "empty body" : r.status()));
        }
        Result best = r.result().getFirst();
        List<double[]> coords = new ArrayList<>();
        if (best.maneuvers() != null) {
            for (Maneuver m : best.maneuvers()) {
                if (m.outcomingPath() == null || m.outcomingPath().geometry() == null) {
                    continue;
                }
                for (Selection s : m.outcomingPath().geometry()) {
                    coords.addAll(parseLineString(s.selection()));
                }
            }
        }
        return new Route(best.totalDistance(), best.totalDuration(), coords, name(), false);
    }

    /** "LINESTRING(76.9 43.2, 76.91 43.21)" -> [[76.9, 43.2], [76.91, 43.21]] */
    static List<double[]> parseLineString(String wkt) {
        List<double[]> points = new ArrayList<>();
        if (wkt == null) {
            return points;
        }
        int open = wkt.indexOf('(');
        int close = wkt.lastIndexOf(')');
        if (open < 0 || close <= open) {
            return points;
        }
        for (String pair : wkt.substring(open + 1, close).split(",")) {
            String[] xy = pair.trim().split("\\s+");
            if (xy.length >= 2) {
                points.add(new double[] {Double.parseDouble(xy[0]), Double.parseDouble(xy[1])});
            }
        }
        return points;
    }
}

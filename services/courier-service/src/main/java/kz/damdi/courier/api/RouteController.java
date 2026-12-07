package kz.damdi.courier.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import kz.damdi.courier.routing.Route;
import kz.damdi.courier.routing.RoutingService;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Route between two points, through the configured provider. Proxied by us so the
 * provider and its API key can change without touching any client.
 */
@RestController
@RequestMapping("/api/routes")
@Validated
@Tag(name = "Routing")
public class RouteController {

    private final RoutingService routing;

    public RouteController(RoutingService routing) {
        this.routing = routing;
    }

    @GetMapping
    @Operation(summary = "Road route: GeoJSON-order coordinates [lng, lat], distance (m), duration (s)")
    public Route route(@RequestParam @DecimalMin("-90") @DecimalMax("90") double fromLat,
                       @RequestParam @DecimalMin("-180") @DecimalMax("180") double fromLng,
                       @RequestParam @DecimalMin("-90") @DecimalMax("90") double toLat,
                       @RequestParam @DecimalMin("-180") @DecimalMax("180") double toLng) {
        return routing.route(fromLat, fromLng, toLat, toLng);
    }
}

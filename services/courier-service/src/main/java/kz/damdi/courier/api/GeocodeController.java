package kz.damdi.courier.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import kz.damdi.courier.geocoding.Address;
import kz.damdi.courier.geocoding.GeocodingService;
import org.springframework.validation.annotation.Validated;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/** Point -> street address, e.g. after the customer shares their location. Proxied like routing. */
@RestController
@RequestMapping("/api/geocode")
@Validated
@Tag(name = "Routing")
public class GeocodeController {

    private final GeocodingService geocoding;

    public GeocodeController(GeocodingService geocoding) {
        this.geocoding = geocoding;
    }

    @GetMapping("/reverse")
    @Operation(summary = "Street address for a point; label is null when nothing is known (the user types it)")
    public Address reverse(@RequestParam @DecimalMin("-90") @DecimalMax("90") double lat,
                           @RequestParam @DecimalMin("-180") @DecimalMax("180") double lng) {
        return geocoding.reverse(lat, lng);
    }
}

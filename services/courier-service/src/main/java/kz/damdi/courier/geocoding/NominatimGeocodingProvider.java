package kz.damdi.courier.geocoding;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.Optional;
import org.springframework.web.client.RestClient;

/**
 * OpenStreetMap Nominatim. Default because it needs no key. The public server allows
 * about 1 request/second and requires an identifying User-Agent (set in GeocodingConfig);
 * fine for a demo, for production self-host it or use 2GIS.
 */
public class NominatimGeocodingProvider implements GeocodingProvider {

    private final RestClient http;
    private final String language;

    public NominatimGeocodingProvider(RestClient http, String language) {
        this.http = http;
        this.language = language;
    }

    record Response(@JsonProperty("display_name") String displayName, Parts address) {
    }

    record Parts(String road, String pedestrian, @JsonProperty("house_number") String houseNumber) {
    }

    @Override
    public String name() {
        return "nominatim";
    }

    @Override
    public Optional<Address> reverse(double lat, double lng) {
        Response r = http.get()
            .uri("/reverse?format=jsonv2&addressdetails=1&zoom=18&lat={lat}&lon={lng}&accept-language={lang}",
                lat, lng, language)
            .retrieve()
            .body(Response.class);
        if (r == null || r.displayName() == null) {
            return Optional.empty();
        }
        return Optional.of(new Address(label(r), r.displayName(), name()));
    }

    /** "Street 12" when the parts are known, otherwise the first two parts of the full text. */
    static String label(Response r) {
        Parts p = r.address();
        String street = p == null ? null : (p.road() != null ? p.road() : p.pedestrian());
        if (street != null) {
            return p.houseNumber() != null ? street + " " + p.houseNumber() : street;
        }
        String[] parts = r.displayName().split(",\\s*");
        return parts.length > 1 ? parts[0] + ", " + parts[1] : parts[0];
    }
}

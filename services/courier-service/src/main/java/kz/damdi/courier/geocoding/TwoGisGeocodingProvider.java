package kz.damdi.courier.geocoding;

import com.fasterxml.jackson.annotation.JsonProperty;
import java.util.List;
import java.util.Optional;
import org.springframework.web.client.RestClient;

/** 2GIS Catalog API reverse geocoding (needs TWOGIS_API_KEY). Good coverage of Kazakhstan. */
public class TwoGisGeocodingProvider implements GeocodingProvider {

    private final RestClient http;
    private final String apiKey;

    public TwoGisGeocodingProvider(RestClient http, String apiKey) {
        this.http = http;
        this.apiKey = apiKey;
    }

    record Response(Result result) {
    }

    record Result(List<Item> items) {
    }

    record Item(String name, @JsonProperty("full_name") String fullName,
                @JsonProperty("address_name") String addressName) {
    }

    @Override
    public String name() {
        return "2gis";
    }

    @Override
    public Optional<Address> reverse(double lat, double lng) {
        Response r = http.get()
            .uri("/3.0/items/geocode?lat={lat}&lon={lng}&fields=items.address_name,items.full_name&key={key}",
                lat, lng, apiKey)
            .retrieve()
            .body(Response.class);
        if (r == null || r.result() == null || r.result().items() == null || r.result().items().isEmpty()) {
            return Optional.empty();
        }
        Item first = r.result().items().get(0);
        String label = first.addressName() != null ? first.addressName() : first.name();
        return Optional.of(new Address(label, first.fullName() != null ? first.fullName() : label, name()));
    }
}

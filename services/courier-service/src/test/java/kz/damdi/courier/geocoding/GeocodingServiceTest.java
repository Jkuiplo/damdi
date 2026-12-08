package kz.damdi.courier.geocoding;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.Optional;
import org.junit.jupiter.api.Test;

class GeocodingServiceTest {

    @Test
    void providerFailureMeansNoAddressNotAnError() {
        GeocodingProvider broken = new GeocodingProvider() {
            public String name() { return "broken"; }
            public Optional<Address> reverse(double lat, double lng) { throw new IllegalStateException("down"); }
        };
        Address a = new GeocodingService(broken).reverse(51.1, 71.4);
        assertThat(a.label()).isNull();
        assertThat(a.provider()).isEqualTo("broken");
    }

    @Test
    void nominatimLabelUsesStreetAndHouseNumber() {
        var r = new NominatimGeocodingProvider.Response("40, улица Кенесары, Астана, Казахстан",
            new NominatimGeocodingProvider.Parts("улица Кенесары", null, "40"));
        assertThat(NominatimGeocodingProvider.label(r)).isEqualTo("улица Кенесары 40");
    }

    @Test
    void nominatimLabelFallsBackToFirstPartsOfFullText() {
        var r = new NominatimGeocodingProvider.Response("Байтерек, Нуржол бульвар, Астана", null);
        assertThat(NominatimGeocodingProvider.label(r)).isEqualTo("Байтерек, Нуржол бульвар");
    }
}

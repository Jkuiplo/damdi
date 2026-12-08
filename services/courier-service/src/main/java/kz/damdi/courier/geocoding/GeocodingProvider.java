package kz.damdi.courier.geocoding;

import java.util.Optional;

/** Coordinates -> street address. One implementation per map vendor (adapter). */
public interface GeocodingProvider {

    String name();

    Optional<Address> reverse(double lat, double lng);
}

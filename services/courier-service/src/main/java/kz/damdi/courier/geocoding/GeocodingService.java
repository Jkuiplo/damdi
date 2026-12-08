package kz.damdi.courier.geocoding;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

/**
 * Never fails the caller: if the provider is down or knows nothing, the answer is
 * "no address" and the user simply types it. Coordinates are what the order really needs.
 */
public class GeocodingService {

    private static final Logger log = LoggerFactory.getLogger(GeocodingService.class);

    private final GeocodingProvider provider;

    public GeocodingService(GeocodingProvider provider) {
        this.provider = provider;
    }

    public Address reverse(double lat, double lng) {
        try {
            return provider.reverse(lat, lng).orElse(Address.none(provider.name()));
        } catch (RuntimeException e) {
            // no coordinates in the log: a home location is personal data
            log.warn("Reverse geocoding failed provider={}: {}", provider.name(), e.toString());
            return Address.none(provider.name());
        }
    }
}

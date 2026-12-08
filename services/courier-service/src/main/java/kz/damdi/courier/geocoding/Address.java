package kz.damdi.courier.geocoding;

/**
 * Result of a reverse geocode.
 *
 * @param label    short form for an address field, e.g. "Kenesary St 40" (null if unknown)
 * @param full     the provider's full text, for display
 * @param provider which provider answered
 */
public record Address(String label, String full, String provider) {

    public static Address none(String provider) {
        return new Address(null, null, provider);
    }
}

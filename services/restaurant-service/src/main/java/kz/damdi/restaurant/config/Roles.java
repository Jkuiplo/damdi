package kz.damdi.restaurant.config;

/** Role names as they appear in the JWT "role" claim. Same list in every service. */
public final class Roles {
    public static final String CUSTOMER = "CUSTOMER";
    public static final String RESTAURANT_STAFF = "RESTAURANT_STAFF";
    public static final String RESTAURANT_OWNER = "RESTAURANT_OWNER";
    public static final String COURIER = "COURIER";
    public static final String ADMIN = "ADMIN";
    /** Used only by service-to-service calls. */
    public static final String SERVICE = "SERVICE";

    private Roles() {
    }
}

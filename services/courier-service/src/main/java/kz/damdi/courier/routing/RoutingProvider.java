package kz.damdi.courier.routing;

/** A routing API behind an adapter, so the provider can change with one env var (ROUTING_PROVIDER). */
public interface RoutingProvider {

    String name();

    Route route(double fromLat, double fromLng, double toLat, double toLng);
}

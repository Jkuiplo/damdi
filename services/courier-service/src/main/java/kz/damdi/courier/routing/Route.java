package kz.damdi.courier.routing;

import java.util.List;

/**
 * A route as the frontend draws it.
 *
 * @param coordinates  the polyline as [lng, lat] pairs (GeoJSON order)
 * @param approximate  true when the provider failed and this is a straight line
 */
public record Route(double distanceMeters, double durationSeconds, List<double[]> coordinates,
                    String provider, boolean approximate) {
}

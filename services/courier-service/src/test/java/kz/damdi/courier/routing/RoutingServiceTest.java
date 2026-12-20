package kz.damdi.courier.routing;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import java.util.List;
import org.junit.jupiter.api.Test;

class RoutingServiceTest {

    @Test
    void haversineMatchesKnownDistance() {
        // One degree of latitude is ~111.2 km everywhere.
        assertThat(RoutingService.haversineMeters(43.0, 76.9, 44.0, 76.9)).isCloseTo(111_195, within(100.0));
    }

    @Test
    void fallsBackToStraightLineWhenProviderFails() {
        RoutingProvider broken = new RoutingProvider() {
            public String name() { return "broken"; }
            public Route route(double a, double b, double c, double d) { throw new IllegalStateException("down"); }
        };
        Route r = new RoutingService(broken).route(43.25, 76.94, 43.24, 76.93);
        assertThat(r.approximate()).isTrue();
        assertThat(r.provider()).isEqualTo("straight-line");
        assertThat(r.coordinates()).hasSize(2);
        assertThat(r.coordinates().get(0)).containsExactly(76.94, 43.25); // [lng, lat]
        assertThat(r.durationSeconds()).isCloseTo(r.distanceMeters() / RoutingService.FALLBACK_SPEED_MPS, within(0.01));
    }

    @Test
    void usesProviderRouteWhenItWorks() {
        Route fixed = new Route(1000, 120, List.of(new double[] {1, 2}), "fake", false);
        RoutingProvider ok = new RoutingProvider() {
            public String name() { return "fake"; }
            public Route route(double a, double b, double c, double d) { return fixed; }
        };
        assertThat(new RoutingService(ok).route(0, 0, 1, 1)).isSameAs(fixed);
    }

    @Test
    void retriesAfterFailureAndCachesOnlyTheRoadGeometry() {
        Route road = new Route(1000, 120, List.of(new double[] {1, 2}), "fake", false);
        RoutingProvider provider = org.mockito.Mockito.mock(RoutingProvider.class);
        org.mockito.Mockito.when(provider.route(0, 0, 1, 1)).thenThrow(new IllegalStateException()).thenReturn(road);
        RoutingService service = new RoutingService(provider);
        assertThat(service.route(0, 0, 1, 1).approximate()).isTrue();
        assertThat(service.route(0, 0, 1, 1)).isSameAs(road);
        assertThat(service.route(0, 0, 1, 1)).isSameAs(road);
        org.mockito.Mockito.verify(provider, org.mockito.Mockito.times(2)).route(0, 0, 1, 1);
    }

    @Test
    void parses2GisWktGeometry() {
        List<double[]> pts = TwoGisRoutingProvider.parseLineString("LINESTRING(76.9 43.2, 76.91 43.21,76.92 43.22)");
        assertThat(pts).hasSize(3);
        assertThat(pts.get(1)).containsExactly(76.91, 43.21);
        assertThat(TwoGisRoutingProvider.parseLineString(null)).isEmpty();
        assertThat(TwoGisRoutingProvider.parseLineString("garbage")).isEmpty();
    }
}

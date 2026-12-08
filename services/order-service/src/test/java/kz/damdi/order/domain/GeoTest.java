package kz.damdi.order.domain;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;

import org.junit.jupiter.api.Test;

class GeoTest {

    @Test
    void samePointIsZero() {
        assertThat(Geo.distanceKm(51.128, 71.430, 51.128, 71.430)).isZero();
    }

    @Test
    void astanaToAlmatyIsAbout970Km() {
        assertThat(Geo.distanceKm(51.128, 71.430, 43.238, 76.946)).isCloseTo(970, within(15.0));
    }

    @Test
    void oneHundredthOfADegreeOfLatitudeIsAbout1point1Km() {
        assertThat(Geo.distanceKm(51.0, 71.0, 51.01, 71.0)).isCloseTo(1.11, within(0.01));
    }
}

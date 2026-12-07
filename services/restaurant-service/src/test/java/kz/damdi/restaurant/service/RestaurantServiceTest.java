package kz.damdi.restaurant.service;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;

class RestaurantServiceTest {

    @Test
    void escapeLikeTreatsWildcardsLiterally() {
        assertThat(RestaurantService.escapeLike("  Plov ")).isEqualTo("plov");
        assertThat(RestaurantService.escapeLike("50%_off!")).isEqualTo("50!%!_off!!");
    }
}

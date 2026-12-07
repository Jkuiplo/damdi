package kz.damdi.restaurant.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.UUID;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.config.Roles;
import org.junit.jupiter.api.Test;

class RestaurantAccessTest {

    private static final UUID MINE = UUID.randomUUID();
    private static final UUID OTHER = UUID.randomUUID();

    private static CurrentUser user(String role, UUID restaurantId) {
        return new CurrentUser(UUID.randomUUID(), role, restaurantId);
    }

    @Test
    void adminManagesAnyRestaurant() {
        assertThat(RestaurantAccess.canManage(user(Roles.ADMIN, null), OTHER)).isTrue();
    }

    @Test
    void ownerManagesOnlyOwnRestaurant() {
        CurrentUser owner = user(Roles.RESTAURANT_OWNER, MINE);
        assertThat(RestaurantAccess.canManage(owner, MINE)).isTrue();
        assertThat(RestaurantAccess.canManage(owner, OTHER)).isFalse();
    }

    @Test
    void staffCannotEditMenuButCanToggleAvailabilityOfOwnRestaurant() {
        CurrentUser staff = user(Roles.RESTAURANT_STAFF, MINE);
        assertThat(RestaurantAccess.canManage(staff, MINE)).isFalse();
        assertThat(RestaurantAccess.canToggleAvailability(staff, MINE)).isTrue();
        assertThat(RestaurantAccess.canToggleAvailability(staff, OTHER)).isFalse();
    }

    @Test
    void customerAndCourierCannotChangeAnything() {
        for (String role : new String[] {Roles.CUSTOMER, Roles.COURIER}) {
            assertThat(RestaurantAccess.canManage(user(role, null), MINE)).isFalse();
            assertThat(RestaurantAccess.canToggleAvailability(user(role, null), MINE)).isFalse();
        }
    }

    @Test
    void userWithoutRestaurantClaimIsNeverAnInsider() {
        assertThat(RestaurantAccess.canManage(user(Roles.RESTAURANT_OWNER, null), MINE)).isFalse();
    }
}

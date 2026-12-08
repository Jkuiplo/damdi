package kz.damdi.order.service;

import static org.mockito.Mockito.inOrder;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;

import java.time.Instant;
import kz.damdi.order.client.RestaurantClient;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.domain.User;
import kz.damdi.order.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.mockito.InOrder;

class TokenRevocationsTest {

    UserRepository users = mock(UserRepository.class);
    RestaurantClient restaurantClient = mock(RestaurantClient.class);
    TokenRevocations revocations = new TokenRevocations(users, restaurantClient);

    private static User user(String role) {
        User u = new User("x@damdi.kz", "hash", "X", role, Instant.now());
        u.block(Instant.now());          // token version 1
        return u;
    }

    @Test
    void restaurantRolesArePushedAfterOurOwnWriteIsFlushed() {
        for (String role : new String[] {Roles.ADMIN, Roles.RESTAURANT_OWNER, Roles.RESTAURANT_STAFF}) {
            User u = user(role);
            revocations.pushToOtherServices(u);
            InOrder order = inOrder(users, restaurantClient);
            order.verify(users).flush();
            order.verify(restaurantClient).raiseTokenVersion(u.getId(), 1);
        }
    }

    @Test
    void customersAndCouriersHaveNothingToRevokeThere() {
        revocations.pushToOtherServices(user(Roles.CUSTOMER));
        revocations.pushToOtherServices(user(Roles.COURIER));
        verifyNoInteractions(restaurantClient);
    }
}

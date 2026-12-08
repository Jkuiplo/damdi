package kz.damdi.order.service;

import kz.damdi.order.client.RestaurantClient;
import kz.damdi.order.domain.User;
import kz.damdi.order.repository.UserRepository;
import org.springframework.stereotype.Component;

/**
 * After a user's token version went up (block, new password, reset, moved to another
 * restaurant), restaurant-service must learn it too, or the old tokens keep working there.
 * Only for the roles that can change something there; customers and couriers have nothing
 * to do in restaurant-service (couriers are switched off in courier-service instead).
 */
@Component
public class TokenRevocations {

    private final UserRepository users;
    private final RestaurantClient restaurantClient;

    public TokenRevocations(UserRepository users, RestaurantClient restaurantClient) {
        this.users = users;
        this.restaurantClient = restaurantClient;
    }

    /** Call inside the transaction of the change: if restaurant-service does not answer, it rolls back (503). */
    public void pushToOtherServices(User user) {
        if (!user.canChangeRestaurantData()) {
            return;
        }
        // Write our side first, so a database error cannot leave restaurant-service one version ahead.
        users.flush();
        restaurantClient.raiseTokenVersion(user.getId(), user.getTokenVersion());
    }
}

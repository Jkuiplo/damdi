package kz.damdi.restaurant.service;

import java.util.UUID;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.config.Roles;

/**
 * Who may change what, in one place. Role checks at the controller
 * (@PreAuthorize) say "this kind of user may call this endpoint"; these checks
 * add "...but only for their own restaurant".
 */
public final class RestaurantAccess {

    private RestaurantAccess() {
    }

    /** Edit restaurant details and the menu: admin, or the owner of this restaurant. */
    public static boolean canManage(CurrentUser user, UUID restaurantId) {
        return user.isAdmin()
            || (Roles.RESTAURANT_OWNER.equals(user.role()) && user.worksAt(restaurantId));
    }

    /** Mark an item sold out / back in stock: also allowed for the restaurant's staff. */
    public static boolean canToggleAvailability(CurrentUser user, UUID restaurantId) {
        return canManage(user, restaurantId)
            || (Roles.RESTAURANT_STAFF.equals(user.role()) && user.worksAt(restaurantId));
    }
}

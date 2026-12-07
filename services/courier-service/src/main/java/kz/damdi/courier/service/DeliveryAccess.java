package kz.damdi.courier.service;

import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.domain.Assignment;
import kz.damdi.courier.domain.Roles;

/** Who may watch a delivery (live position, photos). */
public final class DeliveryAccess {

    private DeliveryAccess() {
    }

    public static boolean canWatch(CurrentUser user, Assignment a) {
        return switch (user.role()) {
            case Roles.ADMIN, Roles.SERVICE -> true;
            case Roles.CUSTOMER -> a.getCustomerId().equals(user.userId());
            case Roles.COURIER -> a.getCourierId().equals(user.courierId());
            case Roles.RESTAURANT_STAFF, Roles.RESTAURANT_OWNER -> a.getRestaurantId().equals(user.restaurantId());
            default -> false;
        };
    }
}

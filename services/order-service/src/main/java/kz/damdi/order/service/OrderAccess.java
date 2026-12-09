package kz.damdi.order.service;

import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.domain.Order;
import kz.damdi.order.domain.OrderStatus;
import kz.damdi.order.domain.Roles;

/** Who may SEE an order. (Who may CHANGE it is decided by OrderTransitions.) */
public final class OrderAccess {

    private OrderAccess() {
    }

    public static boolean canView(CurrentUser user, Order order) {
        return switch (user.role()) {
            case Roles.ADMIN, Roles.SERVICE -> true;
            case Roles.CUSTOMER -> order.getCustomerId().equals(user.userId());
            case Roles.RESTAURANT_STAFF, Roles.RESTAURANT_OWNER -> order.getRestaurantId().equals(user.restaurantId());
            case Roles.COURIER -> user.courierId() != null
                && (user.courierId().equals(order.getCourierId()) || isClaimable(order));
            default -> false;
        };
    }

    /**
     * Who may see the apartment details and the phone: the customer, admins and services, and the
     * order's own courier while delivering it. Not restaurant staff or owners, not other couriers,
     * and not the courier after the order is finished.
     */
    public static boolean canSeeContact(CurrentUser user, Order order) {
        return switch (user.role()) {
            case Roles.ADMIN, Roles.SERVICE -> true;
            case Roles.CUSTOMER -> order.getCustomerId().equals(user.userId());
            case Roles.COURIER -> user.courierId() != null && user.courierId().equals(order.getCourierId())
                && isActive(order.getStatus());
            default -> false;
        };
    }

    /** A courier may look at an unassigned order before claiming it. */
    public static boolean isClaimable(Order order) {
        return order.getCourierId() == null && OrderService.CLAIMABLE.contains(order.getStatus());
    }

    static boolean isActive(OrderStatus s) {
        return !s.isTerminal();
    }
}

package kz.damdi.order.domain;

import static kz.damdi.order.domain.OrderStatus.ACCEPTED;
import static kz.damdi.order.domain.OrderStatus.CANCELLED;
import static kz.damdi.order.domain.OrderStatus.CREATED;
import static kz.damdi.order.domain.OrderStatus.DELIVERED;
import static kz.damdi.order.domain.OrderStatus.PICKED_UP;
import static kz.damdi.order.domain.OrderStatus.PREPARING;
import static kz.damdi.order.domain.OrderStatus.READY;

import java.util.EnumMap;
import java.util.Map;
import java.util.Set;

/**
 * The order life cycle, in two layers.
 *
 * 1. The graph: which status may follow which.
 *    CREATED -> ACCEPTED -> PREPARING -> READY -> PICKED_UP -> DELIVERED,
 *    and CANCELLED from any step before PICKED_UP.
 *
 * 2. The actors: who may take each step.
 *    - restaurant staff (of this restaurant): accept, start preparing, mark ready, cancel/reject
 *    - courier (assigned to this order):      picked up
 *    - SERVICE (courier-service, after the delivery photo is verified): delivered
 *    - customer (who placed the order):       cancel, only while still CREATED
 *    - admin:                                 any step of the graph
 *
 * An admin "force" bypasses both layers; that lives in Order#force.
 * Pure Java on purpose: no Spring, no database, easy to unit test.
 */
public final class OrderTransitions {

    private static final Map<OrderStatus, Set<OrderStatus>> NEXT = new EnumMap<>(OrderStatus.class);

    static {
        NEXT.put(CREATED, Set.of(ACCEPTED, CANCELLED));
        NEXT.put(ACCEPTED, Set.of(PREPARING, CANCELLED));
        NEXT.put(PREPARING, Set.of(READY, CANCELLED));
        NEXT.put(READY, Set.of(PICKED_UP, CANCELLED));
        NEXT.put(PICKED_UP, Set.of(DELIVERED));
        NEXT.put(DELIVERED, Set.of());
        NEXT.put(CANCELLED, Set.of());
    }

    private OrderTransitions() {
    }

    /** Layer 1: is "from -> to" an edge of the graph? */
    public static boolean isValid(OrderStatus from, OrderStatus to) {
        return NEXT.get(from).contains(to);
    }

    /**
     * Layers 1 and 2 together. Throws if the change is impossible or the actor may not do it.
     *
     * @param order  the order as it is now
     * @param to     the requested status
     * @param actor  who asks
     * @param reason free text, required when cancelling on behalf of someone else
     */
    public static void check(Order order, OrderStatus to, Actor actor, String reason) {
        OrderStatus from = order.getStatus();
        if (!isValid(from, to)) {
            throw TransitionDeniedException.invalidState(from, to);
        }
        switch (actor.role()) {
            case Roles.ADMIN -> requireReasonForCancel(to, reason);
            case Roles.RESTAURANT_STAFF -> {
                if (!order.getRestaurantId().equals(actor.restaurantId())) {
                    throw TransitionDeniedException.notAllowed("Order belongs to another restaurant");
                }
                if (to == PICKED_UP || to == DELIVERED) {
                    throw TransitionDeniedException.notAllowed("Only the courier can change this status");
                }
                requireReasonForCancel(to, reason);
            }
            case Roles.COURIER -> {
                if (actor.courierId() == null || !actor.courierId().equals(order.getCourierId())) {
                    throw TransitionDeniedException.notAllowed("Order is not assigned to you");
                }
                if (to != PICKED_UP) {
                    // DELIVERED happens automatically once the delivery photo is verified
                    throw TransitionDeniedException.notAllowed("Couriers can only mark an order as picked up");
                }
            }
            case Roles.CUSTOMER -> {
                if (!order.getCustomerId().equals(actor.userId())) {
                    throw TransitionDeniedException.notAllowed("Not your order");
                }
                if (to != CANCELLED || from != CREATED) {
                    throw TransitionDeniedException.notAllowed(
                        "You can cancel only before the restaurant accepts the order");
                }
            }
            case Roles.SERVICE -> {
                if (to != DELIVERED) {
                    throw TransitionDeniedException.notAllowed("Services may only mark orders as delivered");
                }
            }
            default -> throw TransitionDeniedException.notAllowed("This role cannot change orders");
        }
    }

    private static void requireReasonForCancel(OrderStatus to, String reason) {
        if (to == CANCELLED && (reason == null || reason.isBlank())) {
            throw TransitionDeniedException.notAllowed("A reason is required to cancel an order");
        }
    }
}

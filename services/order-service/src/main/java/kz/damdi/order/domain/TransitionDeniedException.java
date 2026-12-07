package kz.damdi.order.domain;

/**
 * A status change that is not possible. "conflict" means the order is in the wrong
 * state (HTTP 409); otherwise this actor is not allowed to do it (HTTP 403).
 */
public class TransitionDeniedException extends RuntimeException {

    private final boolean conflict;

    private TransitionDeniedException(String message, boolean conflict) {
        super(message);
        this.conflict = conflict;
    }

    public static TransitionDeniedException invalidState(OrderStatus from, OrderStatus to) {
        return new TransitionDeniedException("Cannot change order from " + from + " to " + to, true);
    }

    public static TransitionDeniedException notAllowed(String message) {
        return new TransitionDeniedException(message, false);
    }

    public boolean isConflict() {
        return conflict;
    }
}

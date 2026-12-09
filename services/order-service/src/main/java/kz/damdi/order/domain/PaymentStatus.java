package kz.damdi.order.domain;

/**
 * Where the money is. Not stored: it follows from the payment method and the order status
 * (see {@link Order#paymentStatus()}), so it can never disagree with them.
 */
public enum PaymentStatus {
    /** Cash order on its way: the courier collects the total. */
    PAY_ON_DELIVERY,
    /** Card order (demo), or a cash order that was delivered. */
    PAID,
    /** Card order that was cancelled (demo refund). */
    REFUNDED,
    /** Cash order that was cancelled: nothing was paid. */
    NOT_PAID
}

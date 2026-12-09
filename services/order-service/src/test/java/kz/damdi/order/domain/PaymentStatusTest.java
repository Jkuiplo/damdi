package kz.damdi.order.domain;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/** The payment status is derived from method + order status; this is the whole table. */
class PaymentStatusTest {

    static final Actor ADMIN = new Actor("admin", Roles.ADMIN, UUID.randomUUID(), null, null);

    @ParameterizedTest(name = "{0} {1} -> {2}")
    @CsvSource(textBlock = """
        CASH, CREATED,   PAY_ON_DELIVERY
        CASH, PICKED_UP, PAY_ON_DELIVERY
        CASH, DELIVERED, PAID
        CASH, CANCELLED, NOT_PAID
        CARD, CREATED,   PAID
        CARD, PICKED_UP, PAID
        CARD, DELIVERED, PAID
        CARD, CANCELLED, REFUNDED
        """)
    void derivedFromMethodAndStatus(PaymentMethod method, OrderStatus status, PaymentStatus expected) {
        Instant now = Instant.parse("2026-01-01T10:00:00Z");
        Order o = Order.create(UUID.randomUUID(), new Order.Pickup(UUID.randomUUID(), "R", "a", 51.1, 71.4, 15),
            new Order.Dropoff("home", 51.12, 71.42, null), new Order.Checkout(null, null, method),
            List.of(new OrderItem(UUID.randomUUID(), "Plov", 300_000, 1)), 50_000, ADMIN, now);
        if (status != OrderStatus.CREATED) {
            o.force(status, ADMIN, "test", now);
        }
        assertThat(o.paymentStatus()).isEqualTo(expected);
    }
}

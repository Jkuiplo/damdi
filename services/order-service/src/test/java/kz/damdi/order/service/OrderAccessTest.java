package kz.damdi.order.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.domain.Actor;
import kz.damdi.order.domain.Order;
import kz.damdi.order.domain.OrderItem;
import kz.damdi.order.domain.OrderStatus;
import kz.damdi.order.domain.Roles;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * Who may SEE an order (GET /api/orders/{id}; everyone else gets 404). Tenant A vs tenant B
 * for every role. Columns are the order's state:
 *   NEW = CREATED, OPEN = ACCEPTED without courier, READY = READY without courier,
 *   TAKEN = READY with "our" courier, ONWAY = PICKED_UP, DONE = DELIVERED.
 */
class OrderAccessTest {

    static final UUID RESTAURANT_A = UUID.randomUUID();
    static final UUID RESTAURANT_B = UUID.randomUUID();
    static final UUID CUSTOMER_A = UUID.randomUUID();
    static final UUID COURIER_A = UUID.randomUUID();
    static final UUID COURIER_B = UUID.randomUUID();
    static final Instant NOW = Instant.parse("2026-01-01T10:00:00Z");
    static final Actor ADMIN = new Actor("admin", Roles.ADMIN, UUID.randomUUID(), null, null);

    static CurrentUser viewer(String name) {
        return switch (name) {
            case "customerA" -> new CurrentUser(CUSTOMER_A.toString(), Roles.CUSTOMER, null, null);
            case "customerB" -> new CurrentUser(UUID.randomUUID().toString(), Roles.CUSTOMER, null, null);
            case "staffA" -> new CurrentUser(UUID.randomUUID().toString(), Roles.RESTAURANT_STAFF, RESTAURANT_A, null);
            case "staffB" -> new CurrentUser(UUID.randomUUID().toString(), Roles.RESTAURANT_STAFF, RESTAURANT_B, null);
            case "ownerA" -> new CurrentUser(UUID.randomUUID().toString(), Roles.RESTAURANT_OWNER, RESTAURANT_A, null);
            case "ownerB" -> new CurrentUser(UUID.randomUUID().toString(), Roles.RESTAURANT_OWNER, RESTAURANT_B, null);
            case "courierA" -> new CurrentUser(UUID.randomUUID().toString(), Roles.COURIER, null, COURIER_A);
            case "courierB" -> new CurrentUser(UUID.randomUUID().toString(), Roles.COURIER, null, COURIER_B);
            case "courierNoProfile" -> new CurrentUser(UUID.randomUUID().toString(), Roles.COURIER, null, null);
            case "admin" -> new CurrentUser(UUID.randomUUID().toString(), Roles.ADMIN, null, null);
            default -> throw new IllegalArgumentException(name);
        };
    }

    /** An order of customer A at restaurant A, moved to the column's state. */
    static Order order(String state) {
        Order o = Order.create(CUSTOMER_A,
            new Order.Pickup(RESTAURANT_A, "R", "addr", 51.1, 71.4, 15),
            new Order.Dropoff("home", 51.12, 71.42, null),
            List.of(new OrderItem(UUID.randomUUID(), "Plov", 300_000, 1)), 50_000, ADMIN, NOW);
        List<OrderStatus> steps = switch (state) {
            case "NEW" -> List.of();
            case "OPEN" -> List.of(OrderStatus.ACCEPTED);
            case "READY", "TAKEN" -> List.of(OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY);
            case "ONWAY" -> List.of(OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY, OrderStatus.PICKED_UP);
            case "DONE" -> List.of(OrderStatus.ACCEPTED, OrderStatus.PREPARING, OrderStatus.READY,
                OrderStatus.PICKED_UP, OrderStatus.DELIVERED);
            default -> throw new IllegalArgumentException(state);
        };
        for (OrderStatus s : steps) {
            if (s == OrderStatus.PICKED_UP || (s == OrderStatus.READY && state.equals("TAKEN"))) {
                o.assignCourier(COURIER_A, NOW);
            }
            o.transition(s, ADMIN, null, NOW);
        }
        return o;
    }

    @ParameterizedTest(name = "{0}")
    @CsvSource(delimiter = '|', textBlock = """
        # viewer         | NEW | OPEN | READY | TAKEN | ONWAY | DONE
        customerA        | Y   | Y    | Y     | Y     | Y     | Y
        customerB        | N   | N    | N     | N     | N     | N
        staffA           | Y   | Y    | Y     | Y     | Y     | Y
        staffB           | N   | N    | N     | N     | N     | N
        ownerA           | Y   | Y    | Y     | Y     | Y     | Y
        ownerB           | N   | N    | N     | N     | N     | N
        courierA         | N   | Y    | Y     | Y     | Y     | Y
        courierB         | N   | Y    | Y     | N     | N     | N
        courierNoProfile | N   | N    | N     | N     | N     | N
        admin            | Y   | Y    | Y     | Y     | Y     | Y
        """)
    void whoMaySeeAnOrder(String who, String created, String open, String ready, String taken, String onWay, String done) {
        String[] states = {"NEW", "OPEN", "READY", "TAKEN", "ONWAY", "DONE"};
        String[] expected = {created, open, ready, taken, onWay, done};
        for (int i = 0; i < states.length; i++) {
            assertThat(OrderAccess.canView(viewer(who), order(states[i]))).as("%s sees %s", who, states[i])
                .isEqualTo(expected[i].equals("Y"));
        }
    }

    @ParameterizedTest(name = "{0}")
    @CsvSource(delimiter = '|', textBlock = """
        # viewer         | NEW | OPEN | READY | TAKEN | ONWAY | DONE
        customerA        | Y   | Y    | Y     | Y     | Y     | Y
        customerB        | N   | N    | N     | N     | N     | N
        staffA           | N   | N    | N     | N     | N     | N
        ownerA           | N   | N    | N     | N     | N     | N
        courierA         | N   | N    | N     | Y     | Y     | N
        courierB         | N   | N    | N     | N     | N     | N
        courierNoProfile | N   | N    | N     | N     | N     | N
        admin            | Y   | Y    | Y     | Y     | Y     | Y
        """)
    void whoMaySeeThePhoneAndApartment(String who, String created, String open, String ready, String taken,
                                       String onWay, String done) {
        String[] states = {"NEW", "OPEN", "READY", "TAKEN", "ONWAY", "DONE"};
        String[] expected = {created, open, ready, taken, onWay, done};
        for (int i = 0; i < states.length; i++) {
            assertThat(OrderAccess.canSeeContact(viewer(who), order(states[i]))).as("%s: %s", who, states[i])
                .isEqualTo(expected[i].equals("Y"));
        }
    }
}

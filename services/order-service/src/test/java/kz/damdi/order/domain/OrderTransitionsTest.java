package kz.damdi.order.domain;

import static kz.damdi.order.domain.OrderStatus.ACCEPTED;
import static kz.damdi.order.domain.OrderStatus.CANCELLED;
import static kz.damdi.order.domain.OrderStatus.CREATED;
import static kz.damdi.order.domain.OrderStatus.DELIVERED;
import static kz.damdi.order.domain.OrderStatus.PICKED_UP;
import static kz.damdi.order.domain.OrderStatus.PREPARING;
import static kz.damdi.order.domain.OrderStatus.READY;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.time.Instant;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import kz.damdi.order.api.dto.OrderDto;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.provider.MethodSource;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class OrderTransitionsTest {
    @Test
    void onlyCourierSeesOrderEarnings() {
        Order order = orderIn(PICKED_UP);
        assertThat(OrderDto.forViewer(order, Roles.COURIER).courierEarningsMinor()).isEqualTo(order.getCourierEarningsMinor());
        for (String role : List.of(Roles.CUSTOMER, Roles.RESTAURANT_OWNER, Roles.RESTAURANT_STAFF)) {
            assertThat(OrderDto.forViewer(order, role).courierEarningsMinor()).isNull();
        }
    }

    static final UUID RESTAURANT = UUID.randomUUID();
    static final UUID CUSTOMER = UUID.randomUUID();
    static final UUID COURIER = UUID.randomUUID();
    static final Instant NOW = Instant.parse("2026-01-01T10:00:00Z");

    static final Actor ADMIN = new Actor("admin", Roles.ADMIN, UUID.randomUUID(), null, null);
    static final Actor STAFF = new Actor("staff", Roles.RESTAURANT_STAFF, UUID.randomUUID(), RESTAURANT, null);
    static final Actor OTHER_STAFF = new Actor("s2", Roles.RESTAURANT_STAFF, UUID.randomUUID(), UUID.randomUUID(), null);
    static final Actor OWNER = new Actor("owner", Roles.RESTAURANT_OWNER, UUID.randomUUID(), RESTAURANT, null);
    static final Actor THE_COURIER = new Actor("c", Roles.COURIER, UUID.randomUUID(), null, COURIER);
    static final Actor OTHER_COURIER = new Actor("c2", Roles.COURIER, UUID.randomUUID(), null, UUID.randomUUID());
    static final Actor THE_CUSTOMER = new Actor(CUSTOMER.toString(), Roles.CUSTOMER, CUSTOMER, null, null);
    static final Actor OTHER_CUSTOMER = new Actor("x", Roles.CUSTOMER, UUID.randomUUID(), null, null);
    static final Actor SERVICE = new Actor("courier-service", Roles.SERVICE, null, null, null);

    /** A fresh order in the given status (built through the real API, courier assigned when relevant). */
    static Order orderIn(OrderStatus status) {
        Order o = Order.create(CUSTOMER,
            new Order.Pickup(RESTAURANT, "R", "addr", 43.2, 76.9, 15),
            new Order.Dropoff("home", 43.3, 76.95, null),
            List.of(new OrderItem(UUID.randomUUID(), "Plov", 300_000, 2)),
            50_000, THE_CUSTOMER, NOW);
        List<OrderStatus> path = List.of(ACCEPTED, PREPARING, READY, PICKED_UP, DELIVERED);
        if (status == CANCELLED) {
            o.transition(CANCELLED, ADMIN, "test", NOW);
            return o;
        }
        for (OrderStatus next : path) {
            if (o.getStatus() == status) {
                break;
            }
            if (next == READY) {
                o.assignCourier(COURIER, NOW);
            }
            o.transition(next, ADMIN, null, NOW);
        }
        assertThat(o.getStatus()).isEqualTo(status);
        return o;
    }

    @Nested
    class Graph {

        @Test
        void happyPathAndCancellationsAreTheOnlyEdges() {
            var expected = java.util.Map.of(
                CREATED, Set.of(ACCEPTED, CANCELLED),
                ACCEPTED, Set.of(PREPARING, CANCELLED),
                PREPARING, Set.of(READY, CANCELLED),
                READY, Set.of(PICKED_UP, CANCELLED),
                PICKED_UP, Set.of(DELIVERED),
                DELIVERED, Set.<OrderStatus>of(),
                CANCELLED, Set.<OrderStatus>of());
            // Check the full matrix (7 x 7), not only the edges we expect.
            for (OrderStatus from : OrderStatus.values()) {
                for (OrderStatus to : OrderStatus.values()) {
                    assertThat(OrderTransitions.isValid(from, to))
                        .as("%s -> %s", from, to)
                        .isEqualTo(expected.get(from).contains(to));
                }
            }
        }

        @ParameterizedTest
        @EnumSource(OrderStatus.class)
        void terminalStatusesHaveNoWayOut(OrderStatus to) {
            assertThat(OrderTransitions.isValid(DELIVERED, to)).isFalse();
            assertThat(OrderTransitions.isValid(CANCELLED, to)).isFalse();
        }

        @Test
        void cannotSkipSteps() {
            Order o = orderIn(CREATED);
            assertThatThrownBy(() -> o.transition(READY, ADMIN, null, NOW))
                .isInstanceOf(TransitionDeniedException.class)
                .matches(e -> ((TransitionDeniedException) e).isConflict());
        }

        @Test
        void cannotCancelAfterPickup() {
            Order o = orderIn(PICKED_UP);
            assertThatThrownBy(() -> o.transition(CANCELLED, ADMIN, "late", NOW))
                .isInstanceOf(TransitionDeniedException.class);
        }
    }

    @Nested
    class RestaurantStaff {

        @Test
        void staffRunsTheKitchenSteps() {
            Order o = orderIn(CREATED);
            o.transition(ACCEPTED, STAFF, null, NOW);
            o.transition(PREPARING, STAFF, null, NOW);
            o.transition(READY, STAFF, null, NOW);
            assertThat(o.getStatus()).isEqualTo(READY);
        }

        @Test
        void staffOfAnotherRestaurantIsDenied() {
            Order o = orderIn(CREATED);
            assertThatThrownBy(() -> o.transition(ACCEPTED, OTHER_STAFF, null, NOW))
                .isInstanceOf(TransitionDeniedException.class)
                .hasMessageContaining("another restaurant");
        }

        @Test
        void staffCannotMarkPickedUp() {
            Order o = orderIn(READY);
            assertThatThrownBy(() -> o.transition(PICKED_UP, STAFF, null, NOW))
                .isInstanceOf(TransitionDeniedException.class);
        }

        @Test
        void rejectingNeedsAReason() {
            Order o = orderIn(CREATED);
            assertThatThrownBy(() -> o.transition(CANCELLED, STAFF, " ", NOW))
                .hasMessageContaining("reason");
            o.transition(CANCELLED, STAFF, "Out of rice", NOW);
            assertThat(o.getStatus()).isEqualTo(CANCELLED);
        }

        @Test
        void ownerIsReadOnly() {
            Order o = orderIn(CREATED);
            assertThatThrownBy(() -> o.transition(ACCEPTED, OWNER, null, NOW))
                .isInstanceOf(TransitionDeniedException.class);
        }
    }

    @Nested
    class Courier {

        @Test
        void assignedCourierMarksPickedUp() {
            Order o = orderIn(READY);
            o.transition(PICKED_UP, THE_COURIER, null, NOW);
            assertThat(o.getStatus()).isEqualTo(PICKED_UP);
        }

        @Test
        void otherCourierIsDenied() {
            Order o = orderIn(READY);
            assertThatThrownBy(() -> o.transition(PICKED_UP, OTHER_COURIER, null, NOW))
                .hasMessageContaining("not assigned");
        }

        @Test
        void courierCannotMarkDeliveredDirectly() {
            Order o = orderIn(PICKED_UP);
            assertThatThrownBy(() -> o.transition(DELIVERED, THE_COURIER, null, NOW))
                .isInstanceOf(TransitionDeniedException.class);
        }

        @Test
        void courierCanBeAssignedOnlyOnce() {
            Order o = orderIn(ACCEPTED);
            o.assignCourier(COURIER, NOW);
            assertThatCode(() -> o.assignCourier(COURIER, NOW)).doesNotThrowAnyException(); // retry is fine
            assertThatThrownBy(() -> o.assignCourier(UUID.randomUUID(), NOW))
                .hasMessageContaining("already has a courier");
        }

        @Test
        void courierCannotBeAssignedBeforeAcceptOrAfterPickup() {
            assertThatThrownBy(() -> orderIn(CREATED).assignCourier(COURIER, NOW))
                .isInstanceOf(TransitionDeniedException.class);
            assertThatThrownBy(() -> orderIn(CANCELLED).assignCourier(COURIER, NOW))
                .isInstanceOf(TransitionDeniedException.class);
        }
    }

    @Nested
    class Customer {

        @Test
        void customerCancelsOwnNewOrder() {
            Order o = orderIn(CREATED);
            o.transition(CANCELLED, THE_CUSTOMER, null, NOW);
            assertThat(o.getStatus()).isEqualTo(CANCELLED);
        }

        @Test
        void customerCannotCancelAfterAccept() {
            Order o = orderIn(ACCEPTED);
            assertThatThrownBy(() -> o.transition(CANCELLED, THE_CUSTOMER, null, NOW))
                .hasMessageContaining("before the restaurant accepts");
        }

        @Test
        void customerCannotTouchSomeoneElsesOrder() {
            Order o = orderIn(CREATED);
            assertThatThrownBy(() -> o.transition(CANCELLED, OTHER_CUSTOMER, null, NOW))
                .hasMessageContaining("Not your order");
        }

        @Test
        void customerCannotAccept() {
            Order o = orderIn(CREATED);
            assertThatThrownBy(() -> o.transition(ACCEPTED, THE_CUSTOMER, null, NOW))
                .isInstanceOf(TransitionDeniedException.class);
        }
    }

    @Nested
    class ServiceAndAdmin {

        @Test
        void serviceMarksDeliveredAfterPhotoCheck() {
            Order o = orderIn(PICKED_UP);
            o.transition(DELIVERED, SERVICE, null, NOW);
            assertThat(o.getStatus()).isEqualTo(DELIVERED);
        }

        @Test
        void serviceCannotDoAnythingElse() {
            Order o = orderIn(CREATED);
            assertThatThrownBy(() -> o.transition(ACCEPTED, SERVICE, null, NOW))
                .isInstanceOf(TransitionDeniedException.class);
        }

        @Test
        void adminForceIgnoresTheGraphButNeedsAReasonAndIsAudited() {
            Order o = orderIn(DELIVERED);
            assertThatThrownBy(() -> o.force(PREPARING, ADMIN, "", NOW)).hasMessageContaining("reason");
            o.force(PREPARING, ADMIN, "Customer complaint, remake", NOW);
            assertThat(o.getStatus()).isEqualTo(PREPARING);
            OrderStatusChange last = o.getHistory().getLast();
            assertThat(last.isForced()).isTrue();
            assertThat(last.getFromStatus()).isEqualTo(DELIVERED);
            assertThat(last.getReason()).isEqualTo("Customer complaint, remake");
        }

        @Test
        void onlyAdminCanForce() {
            Order o = orderIn(CREATED);
            assertThatThrownBy(() -> o.force(DELIVERED, STAFF, "because", NOW))
                .isInstanceOf(TransitionDeniedException.class);
        }
    }

    /**
     * Cancelling, for every status and every kind of caller. Columns are the order's status:
     * CREATED ACCEPTED PREPARING READY PICKED_UP DELIVERED CANCELLED.
     * OK = cancelled; 403 = this caller may not; 409 = impossible from this status for anyone.
     * The graph is checked before the caller, so after pickup the answer is 409 for everyone.
     * (A missing reason is reported as 403 today; kept as is, see docs/architecture.md.)
     */
    @Nested
    class CancelMatrix {

        static Actor actor(String name) {
            return switch (name) {
                case "customer" -> THE_CUSTOMER;
                case "otherCustomer" -> OTHER_CUSTOMER;
                case "staff" -> STAFF;
                case "otherStaff" -> OTHER_STAFF;
                case "owner" -> OWNER;
                case "courier" -> THE_COURIER;
                case "otherCourier" -> OTHER_COURIER;
                case "service" -> SERVICE;
                case "admin" -> ADMIN;
                default -> throw new IllegalArgumentException(name);
            };
        }

        @ParameterizedTest(name = "{0} {1} reason=''{2}''")
        @CsvSource(delimiter = '|', textBlock = """
            # caller      | how       | reason  | CREATED | ACCEPTED | PREPARING | READY | PICKED_UP | DELIVERED | CANCELLED
            customer      | transition |        | OK      | 403      | 403       | 403   | 409       | 409       | 409
            otherCustomer | transition |        | 403     | 403      | 403       | 403   | 409       | 409       | 409
            staff         | transition | No gas | OK      | OK       | OK        | OK    | 409       | 409       | 409
            staff         | transition |        | 403     | 403      | 403       | 403   | 409       | 409       | 409
            otherStaff    | transition | No gas | 403     | 403      | 403       | 403   | 409       | 409       | 409
            owner         | transition | No gas | 403     | 403      | 403       | 403   | 409       | 409       | 409
            courier       | transition | Flat   | 403     | 403      | 403       | 403   | 409       | 409       | 409
            otherCourier  | transition | Flat   | 403     | 403      | 403       | 403   | 409       | 409       | 409
            service       | transition | x      | 403     | 403      | 403       | 403   | 409       | 409       | 409
            admin         | transition | Called | OK      | OK       | OK        | OK    | 409       | 409       | 409
            admin         | transition |        | 403     | 403      | 403       | 403   | 409       | 409       | 409
            admin         | force      | Called | OK      | OK       | OK        | OK    | OK        | OK        | 409
            admin         | force      |        | 403     | 403      | 403       | 403   | 403       | 403       | 403
            staff         | force      | No gas | 403     | 403      | 403       | 403   | 403       | 403       | 403
            """)
        void cancelAtEveryStatus(String caller, String how, String reason, String created, String accepted,
                                 String preparing, String ready, String pickedUp, String delivered, String cancelled) {
            String[] expected = {created, accepted, preparing, ready, pickedUp, delivered, cancelled};
            OrderStatus[] statuses = OrderStatus.values();
            assertThat(statuses).containsExactly(CREATED, ACCEPTED, PREPARING, READY, PICKED_UP, DELIVERED, CANCELLED);
            for (int i = 0; i < statuses.length; i++) {
                Order o = orderIn(statuses[i]);
                int historyBefore = o.getHistory().size();
                String got = attempt(o, actor(caller), how.equals("force"), reason);
                assertThat(got).as("%s %s from %s", caller, how, statuses[i]).isEqualTo(expected[i]);
                if (got.equals("OK")) {
                    assertThat(o.getStatus()).isEqualTo(CANCELLED);
                    assertThat(o.getHistory().getLast().getReason()).isEqualTo(reason);
                    assertThat(o.getHistory().getLast().isForced()).isEqualTo(how.equals("force"));
                } else {
                    assertThat(o.getStatus()).as("a refused change leaves the order alone").isEqualTo(statuses[i]);
                    assertThat(o.getHistory()).hasSize(historyBefore);
                }
            }
        }

        private static String attempt(Order o, Actor a, boolean force, String reason) {
            try {
                if (force) {
                    o.force(CANCELLED, a, reason, NOW);
                } else {
                    o.transition(CANCELLED, a, reason, NOW);
                }
                return "OK";
            } catch (TransitionDeniedException e) {
                return e.isConflict() ? "409" : "403";
            }
        }
    }

    /** Every move that is NOT an edge of the graph is refused with 409, even for an admin, and changes nothing. */
    @ParameterizedTest(name = "{0} -> {1}")
    @MethodSource("invalidMoves")
    void invalidMovesAreConflictsForEveryone(OrderStatus from, OrderStatus to) {
        Order o = orderIn(from);
        assertThatThrownBy(() -> o.transition(to, ADMIN, "because", NOW))
            .isInstanceOf(TransitionDeniedException.class)
            .matches(e -> ((TransitionDeniedException) e).isConflict());
        assertThat(o.getStatus()).isEqualTo(from);
    }

    static java.util.stream.Stream<org.junit.jupiter.params.provider.Arguments> invalidMoves() {
        return java.util.Arrays.stream(OrderStatus.values()).flatMap(from -> java.util.Arrays.stream(OrderStatus.values())
            .filter(to -> !OrderTransitions.isValid(from, to))
            .map(to -> org.junit.jupiter.params.provider.Arguments.of(from, to)));
    }

    @Test
    void everyChangeIsRecordedInHistory() {
        Order o = orderIn(DELIVERED);
        assertThat(o.getHistory()).extracting(OrderStatusChange::getToStatus)
            .containsExactly(CREATED, ACCEPTED, PREPARING, READY, PICKED_UP, DELIVERED);
    }

    @Test
    void totalsAreComputedFromSnapshotPrices() {
        Order o = orderIn(CREATED);
        assertThat(o.getItemsTotalMinor()).isEqualTo(600_000);
        assertThat(o.getTotalMinor()).isEqualTo(650_000);
    }

    @Test
    void distanceChangesOnlyCourierPay() {
        Order order = Order.create(CUSTOMER,
            new Order.Pickup(RESTAURANT, "R", "addr", 0, 0, 15),
            new Order.Dropoff("home", 0, 0.01, null),
            List.of(new OrderItem(UUID.randomUUID(), "Plov", 300_000, 1)),
            50_000, THE_CUSTOMER, NOW);
        assertThat(order.getCourierEarningsMinor()).isEqualTo(61_119);
        assertThat(order.getTotalMinor()).isEqualTo(350_000);
    }
}

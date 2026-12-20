package kz.damdi.order.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.dto.CreateOrderRequest;
import kz.damdi.order.api.dto.OrderDto;
import kz.damdi.order.api.dto.QuoteRequest;
import kz.damdi.order.audit.AuditAction;
import kz.damdi.order.audit.AuditService;
import kz.damdi.order.client.CourierClient;
import kz.damdi.order.client.RestaurantClient.LookupResponse;
import kz.damdi.order.client.RestaurantClient;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.config.DamdiProperties;
import kz.damdi.order.domain.Order;
import kz.damdi.order.domain.OrderStatus;
import kz.damdi.order.domain.PaymentMethod;
import kz.damdi.order.domain.PaymentStatus;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.domain.User;
import kz.damdi.order.repository.OrderRepository;
import kz.damdi.order.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class OrderServiceTest {

    static final UUID RESTAURANT = UUID.randomUUID();
    static final UUID PLOV = UUID.randomUUID();
    static final UUID TEA = UUID.randomUUID();
    static final UUID CUSTOMER_ID = UUID.randomUUID();
    static final CurrentUser CUSTOMER = new CurrentUser(CUSTOMER_ID.toString(), Roles.CUSTOMER, null, null);

    OrderRepository orders = mock(OrderRepository.class);
    RestaurantClient restaurants = mock(RestaurantClient.class);
    AuditService audit = mock(AuditService.class);
    UserRepository users = mock(UserRepository.class);
    CourierClient courierClient = mock(CourierClient.class);
    OrderService service;

    @BeforeEach
    void setUp() {
        var props = new DamdiProperties(null, null, new DamdiProperties.Orders(50_000, 15),
            new DamdiProperties.Analytics("Asia/Almaty"), null);
        Clock clock = Clock.fixed(Instant.parse("2026-01-01T10:00:00Z"), ZoneOffset.UTC);
        service = new OrderService(orders, restaurants, users, courierClient, audit, props, clock);
    }

    private static LookupResponse menu(boolean active, boolean plovAvailable) {
        return menu(active, plovAvailable, 320_000, Boolean.TRUE, null);
    }

    private static LookupResponse menu(boolean active, boolean plovAvailable, long plovPrice, Boolean openNow,
                                       Instant opensAt) {
        return new LookupResponse(RESTAURANT, "Plov Republic", "Tole Bi 101", 43.25, 76.92, active, 20, List.of(
            new LookupResponse.Item(PLOV, "Wedding plov", plovPrice, plovAvailable),
            new LookupResponse.Item(TEA, "Tea", 80_000, true)), openNow, opensAt);
    }

    private static CreateOrderRequest request(CreateOrderRequest.Line... lines) {
        return new CreateOrderRequest(RESTAURANT, List.of(lines), "Abay 1", 43.24, 76.95, null);
    }

    @Test
    void usesServerPricesAndMergesDuplicateLines() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));

        OrderDto dto = service.create(CUSTOMER, request(
            new CreateOrderRequest.Line(PLOV, 1),
            new CreateOrderRequest.Line(PLOV, 1),
            new CreateOrderRequest.Line(TEA, 1)));

        assertThat(dto.status()).isEqualTo(OrderStatus.CREATED);
        assertThat(dto.customerId()).isEqualTo(CUSTOMER_ID);
        assertThat(dto.items()).hasSize(2);
        assertThat(dto.itemsTotalMinor()).isEqualTo(2 * 320_000 + 80_000);
        assertThat(dto.deliveryFeeMinor()).isEqualTo(50_000);
        assertThat(dto.totalMinor()).isEqualTo(2 * 320_000 + 80_000 + 50_000);
        assertThat(dto.restaurantName()).isEqualTo("Plov Republic");
        assertThat(dto.prepMinutes()).isEqualTo(20);
        verify(orders).save(any(Order.class));
    }

    @Test
    void rejectsItemFromAnotherRestaurant() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        assertThatThrownBy(() -> service.create(CUSTOMER, request(new CreateOrderRequest.Line(UUID.randomUUID(), 1))))
            .isInstanceOf(ApiException.class)
            .hasMessageContaining("no longer on the menu");
        verify(orders, never()).save(any());
    }

    @Test
    void rejectsAddressTooFarFromRestaurant() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        // restaurant is in Almaty (43.25, 76.92); drop-off in Astana is ~970 km away
        var far = new CreateOrderRequest(RESTAURANT, List.of(new CreateOrderRequest.Line(PLOV, 1)),
            "Kabanbay Batyr 1, Astana", 51.128, 71.430, null);
        assertThatThrownBy(() -> service.create(CUSTOMER, far))
            .isInstanceOf(ApiException.class)
            .hasMessageContaining("too far");
        verify(orders, never()).save(any());
    }

    @Test
    void closedRestaurantSaysWhenItOpens() {
        // the clock is 2026-01-01 10:00 UTC = 15:00 in Almaty, a Thursday
        when(restaurants.lookup(eq(RESTAURANT), any()))
            .thenReturn(menu(true, true, 320_000, false, Instant.parse("2026-01-01T13:00:00Z")));
        assertThatThrownBy(() -> service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1))))
            .hasMessage("400 BAD_REQUEST \"Plov Republic is closed now. It opens at 18:00.\"");

        when(restaurants.lookup(eq(RESTAURANT), any()))
            .thenReturn(menu(true, true, 320_000, false, Instant.parse("2026-01-02T05:00:00Z")));
        assertThatThrownBy(() -> service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1))))
            .hasMessageContaining("It opens on Friday at 10:00.");

        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true, 320_000, false, null));
        assertThatThrownBy(() -> service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1))))
            .hasMessageContaining("not taking orders right now");
        verify(orders, never()).save(any());
    }

    @Test
    void olderRestaurantServiceWithoutOpenNowCountsAsOpen() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true, 320_000, null, null));
        assertThat(service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1))).status())
            .isEqualTo(OrderStatus.CREATED);
    }

    @Test
    void anOrderKeepsThePriceItWasPlacedWith() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        OrderDto first = service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1)));

        // the owner raises the price afterwards: only new orders see it
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true, 350_000, true, null));
        OrderDto second = service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1)));

        assertThat(first.items().getFirst().unitPriceMinor()).isEqualTo(320_000);
        assertThat(first.itemsTotalMinor()).isEqualTo(320_000);
        assertThat(second.items().getFirst().unitPriceMinor()).isEqualTo(350_000);
    }

    @Test
    void rejectsSoldOutItem() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, false));
        assertThatThrownBy(() -> service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1))))
            .hasMessageContaining("sold out");
    }

    @Test
    void rejectsInactiveRestaurant() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(false, true));
        assertThatThrownBy(() -> service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1))))
            .hasMessageContaining("not accepting");
    }

    @Test
    void hidesOtherCustomersOrdersAsNotFound() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        OrderDto dto = service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1)));
        var captor = org.mockito.ArgumentCaptor.forClass(Order.class);
        verify(orders).save(captor.capture());
        when(orders.findById(dto.id())).thenReturn(Optional.of(captor.getValue()));

        CurrentUser stranger = new CurrentUser(UUID.randomUUID().toString(), Roles.CUSTOMER, null, null);
        assertThatThrownBy(() -> service.get(dto.id(), stranger))
            .isInstanceOf(ApiException.class)
            .hasMessageContaining("not found");
        assertThat(service.get(dto.id(), CUSTOMER).id()).isEqualTo(dto.id());
    }

    @Test
    void staffGetNoFinancialData() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        OrderDto created = service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1)));
        var captor = org.mockito.ArgumentCaptor.forClass(Order.class);
        verify(orders).save(captor.capture());
        when(orders.findById(created.id())).thenReturn(Optional.of(captor.getValue()));

        CurrentUser staff = new CurrentUser(UUID.randomUUID().toString(), Roles.RESTAURANT_STAFF, RESTAURANT, null);
        OrderDto seen = service.get(created.id(), staff);
        assertThat(seen.totalMinor()).isNull();
        assertThat(seen.itemsTotalMinor()).isNull();
        assertThat(seen.items()).allSatisfy(i -> assertThat(i.unitPriceMinor()).isNull());
        assertThat(seen.items().getFirst().name()).isEqualTo("Wedding plov"); // still sees what to cook
    }

    @Test
    void staffSeesOnlyOwnRestaurantQueue() {
        CurrentUser otherStaff = new CurrentUser(UUID.randomUUID().toString(), Roles.RESTAURANT_STAFF,
            UUID.randomUUID(), null);
        assertThatThrownBy(() -> service.restaurantOrders(RESTAURANT, true, otherStaff))
            .hasMessageContaining("own restaurant");
    }

    private Order placed() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        OrderDto dto = service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1)));
        var captor = org.mockito.ArgumentCaptor.forClass(Order.class);
        verify(orders).save(captor.capture());
        when(orders.findById(dto.id())).thenReturn(Optional.of(captor.getValue()));
        return captor.getValue();
    }

    @Test
    void cancellationsAreAuditedNormalStepsAreNot() {
        Order order = placed();
        CurrentUser staff = new CurrentUser(UUID.randomUUID().toString(), Roles.RESTAURANT_STAFF, RESTAURANT, null);
        service.transition(order.getId(), OrderStatus.ACCEPTED, null, staff);
        org.mockito.Mockito.verifyNoInteractions(audit);

        service.transition(order.getId(), OrderStatus.CANCELLED, "Out of rice", staff);
        verify(audit).record(staff, AuditAction.ORDER_CANCELLED, AuditService.ORDER, order.getId(),
            java.util.Map.of("from", OrderStatus.ACCEPTED, "to", OrderStatus.CANCELLED, "reason", "Out of rice"));
    }

    @Test
    void adminOverridesAreAudited() {
        Order order = placed();
        CurrentUser admin = new CurrentUser(UUID.randomUUID().toString(), Roles.ADMIN, null, null);
        service.force(order.getId(), OrderStatus.DELIVERED, "Courier phone died", admin);
        verify(audit).record(admin, AuditAction.ORDER_FORCE_STATUS, AuditService.ORDER, order.getId(),
            java.util.Map.of("from", OrderStatus.CREATED, "to", OrderStatus.DELIVERED, "reason", "Courier phone died"));
    }

    // ---- phase 4: checkout ----

    private static final CreateOrderRequest.Address FLAT =
        new CreateOrderRequest.Address(" Kabanbay Batyr ", "53", "12", "2", "4", "12K");

    private static CreateOrderRequest checkout(CreateOrderRequest.Address address, String phone, PaymentMethod method,
                                               Long expectedTotal) {
        return new CreateOrderRequest(RESTAURANT, List.of(new CreateOrderRequest.Line(PLOV, 1)), null, 43.24, 76.95,
            "Leave at the door", address, phone, method, expectedTotal);
    }

    private Order saved() {
        var captor = org.mockito.ArgumentCaptor.forClass(Order.class);
        verify(orders).save(captor.capture());
        when(orders.findById(captor.getValue().getId())).thenReturn(Optional.of(captor.getValue()));
        return captor.getValue();
    }

    @Test
    void structuredAddressIsStoredAndTheOneLineAddressIsBuiltFromIt() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        OrderDto dto = service.create(CUSTOMER, checkout(FLAT, "+7 701 000 00 00", PaymentMethod.CARD, null));

        assertThat(dto.dropoffAddress()).isEqualTo("Kabanbay Batyr 53");   // what the courier app reads
        assertThat(dto.address().street()).isEqualTo("Kabanbay Batyr");     // trimmed
        assertThat(dto.address().apartment()).isEqualTo("12");
        assertThat(dto.address().intercom()).isEqualTo("12K");
        assertThat(dto.contactPhone()).isEqualTo("+7 701 000 00 00");
        assertThat(dto.comment()).isEqualTo("Leave at the door");
        assertThat(dto.paymentMethod()).isEqualTo(PaymentMethod.CARD);
        assertThat(dto.paymentStatus()).isEqualTo(PaymentStatus.PAID);
    }

    @Test
    void requestWithoutPhase4FieldsStillWorks() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        OrderDto dto = service.create(CUSTOMER, request(new CreateOrderRequest.Line(PLOV, 1)));
        assertThat(dto.dropoffAddress()).isEqualTo("Abay 1");
        assertThat(dto.address()).isNull();
        assertThat(dto.paymentMethod()).isEqualTo(PaymentMethod.CASH);
        assertThat(dto.paymentStatus()).isEqualTo(PaymentStatus.PAY_ON_DELIVERY);
    }

    @Test
    void phoneDefaultsToTheProfilePhone() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        User user = mock(User.class);
        when(user.getPhone()).thenReturn("+77010000001");
        when(users.findById(CUSTOMER_ID)).thenReturn(Optional.of(user));
        assertThat(service.create(CUSTOMER, checkout(FLAT, " ", null, null)).contactPhone()).isEqualTo("+77010000001");
    }

    @Test
    void anAddressIsRequired() {
        assertThatThrownBy(() -> service.create(CUSTOMER, checkout(null, null, null, null)))
            .hasMessageContaining("delivery address is required");
        verify(orders, never()).save(any());
    }

    @Test
    void quoteHasTheSameNumbersAsTheOrder() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        var quote = service.quote(new QuoteRequest(RESTAURANT,
            List.of(new CreateOrderRequest.Line(PLOV, 2), new CreateOrderRequest.Line(TEA, 1)), 43.24, 76.95));
        OrderDto order = service.create(CUSTOMER, request(
            new CreateOrderRequest.Line(PLOV, 2), new CreateOrderRequest.Line(TEA, 1)));

        assertThat(quote.itemsTotalMinor()).isEqualTo(order.itemsTotalMinor());
        assertThat(quote.deliveryFeeMinor()).isEqualTo(order.deliveryFeeMinor());
        assertThat(quote.totalMinor()).isEqualTo(order.totalMinor());
        assertThat(quote.distanceKm()).isBetween(1.0, 5.0);
        verify(orders).save(any());                     // only the order; the quote saves nothing
    }

    @Test
    void refusesWhenTheTotalChangedAfterTheCustomerSawIt() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        long seen = 320_000 + 50_000;
        assertThat(service.create(CUSTOMER, checkout(FLAT, null, null, seen)).totalMinor()).isEqualTo(seen);

        // the owner raised the price between the quote and "Confirm"
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true, 350_000, true, null));
        assertThatThrownBy(() -> service.create(CUSTOMER, checkout(FLAT, null, null, seen)))
            .isInstanceOf(ApiException.class)
            .hasMessageContaining("409")
            .hasMessageContaining("total has changed");
        verify(orders).save(any());                     // still only the first one
    }

    @Test
    void contactDetailsOnlyForCustomerAssignedCourierAndAdmin() {
        when(restaurants.lookup(eq(RESTAURANT), any())).thenReturn(menu(true, true));
        service.create(CUSTOMER, checkout(FLAT, "+77010000002", null, null));
        Order order = saved();
        CurrentUser admin = new CurrentUser(UUID.randomUUID().toString(), Roles.ADMIN, null, null);
        order.transition(OrderStatus.ACCEPTED, admin.toActor(), null, Instant.now());

        CurrentUser staff = new CurrentUser(UUID.randomUUID().toString(), Roles.RESTAURANT_STAFF, RESTAURANT, null);
        CurrentUser owner = new CurrentUser(UUID.randomUUID().toString(), Roles.RESTAURANT_OWNER, RESTAURANT, null);
        UUID courierId = UUID.randomUUID();
        CurrentUser courier = new CurrentUser(UUID.randomUUID().toString(), Roles.COURIER, null, courierId);

        when(orders.findByCourierIdIsNullAndStatusInOrderByCreatedAtAsc(any())).thenReturn(List.of(order));
        OrderDto inPool = service.availableForCouriers().getFirst();
        assertThat(inPool.contactPhone()).isNull();
        assertThat(inPool.address()).isNull();
        assertThat(inPool.dropoffAddress()).isEqualTo("Kabanbay Batyr 53");   // enough to decide
        assertThat(service.get(order.getId(), courier).contactPhone()).isNull();
        assertThat(service.get(order.getId(), staff).contactPhone()).isEqualTo("+77010000002");
        assertThat(service.get(order.getId(), staff).address()).isNull();
        assertThat(service.get(order.getId(), owner).address()).isNull();

        order.assignCourier(courierId, Instant.now());
        assertThat(service.get(order.getId(), courier).contactPhone()).isEqualTo("+77010000002");
        assertThat(service.get(order.getId(), courier).address().floor()).isEqualTo("4");
        assertThat(service.get(order.getId(), CUSTOMER).contactPhone()).isEqualTo("+77010000002");
        assertThat(service.get(order.getId(), admin).contactPhone()).isEqualTo("+77010000002");

        // once the delivery is over the courier no longer needs them
        order.force(OrderStatus.DELIVERED, admin.toActor(), "test", Instant.now());
        assertThat(service.get(order.getId(), courier).contactPhone()).isNull();
        assertThat(service.get(order.getId(), staff).contactPhone()).isNull();
    }

    // ---- phase 5: courier assignment ----

    private static final CurrentUser STAFF = new CurrentUser(UUID.randomUUID().toString(), Roles.RESTAURANT_STAFF,
        RESTAURANT, null);

    @Test
    void courierServiceHearsWhenCookingStartsAndWhenTheOrderIsCancelled() {
        Order order = placed();
        service.transition(order.getId(), OrderStatus.ACCEPTED, null, STAFF);
        verify(courierClient, never()).orderUpdated(any());       // accepting alone does not start offers

        service.transition(order.getId(), OrderStatus.PREPARING, null, STAFF);
        var captor = org.mockito.ArgumentCaptor.forClass(CourierClient.OrderUpdate.class);
        verify(courierClient).orderUpdated(captor.capture());
        assertThat(captor.getValue().status()).isEqualTo("PREPARING");
        assertThat(captor.getValue().cashToCollectMinor()).isEqualTo(order.getTotalMinor());   // a cash order

        service.transition(order.getId(), OrderStatus.CANCELLED, "Out of rice", STAFF);
        verify(courierClient, org.mockito.Mockito.times(2)).orderUpdated(captor.capture());
        assertThat(captor.getValue().status()).isEqualTo("CANCELLED");
    }

    @Test
    void aCourierCanGiveBackOnlyTheirOwnOrderBeforePickup() {
        Order order = placed();
        CurrentUser admin = new CurrentUser(UUID.randomUUID().toString(), Roles.ADMIN, null, null);
        UUID courierA = UUID.randomUUID();
        service.transition(order.getId(), OrderStatus.ACCEPTED, null, STAFF);
        order.assignCourier(courierA, Instant.now());

        assertThatThrownBy(() -> service.unassignCourier(order.getId(), UUID.randomUUID()))
            .hasMessageContaining("assigned to another courier");
        service.unassignCourier(order.getId(), courierA);
        assertThat(order.getCourierId()).isNull();
        service.unassignCourier(order.getId(), courierA);           // a retry changes nothing

        order.assignCourier(courierA, Instant.now());
        order.force(OrderStatus.PICKED_UP, admin.toActor(), "test", Instant.now());
        assertThatThrownBy(() -> service.unassignCourier(order.getId(), courierA))
            .hasMessageContaining("only be given back before pickup");
    }

    @Test
    void anAdminReassignIsAuditedAndWorksOnTheWay() {
        Order order = placed();
        UUID adminId = UUID.randomUUID();
        UUID courierA = UUID.randomUUID();
        UUID courierB = UUID.randomUUID();
        assertThatThrownBy(() -> service.reassignCourier(order.getId(), courierB, adminId, "x"))
            .hasMessageContaining("Only an accepted");                // not accepted yet

        service.transition(order.getId(), OrderStatus.ACCEPTED, null, STAFF);
        order.assignCourier(courierA, Instant.now());
        order.force(OrderStatus.PICKED_UP, new CurrentUser(adminId.toString(), Roles.ADMIN, null, null).toActor(),
            "test", Instant.now());
        service.reassignCourier(order.getId(), courierB, adminId, "Bike broke");

        assertThat(order.getCourierId()).isEqualTo(courierB);
        verify(audit).record(any(), eq(AuditAction.ORDER_COURIER_REASSIGNED), eq(AuditService.ORDER),
            eq(order.getId()), eq(java.util.Map.of("fromCourier", courierA.toString(), "toCourier", courierB.toString(),
                "reason", "Bike broke")));
    }
}

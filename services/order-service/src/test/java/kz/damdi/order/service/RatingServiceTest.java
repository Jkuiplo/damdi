package kz.damdi.order.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.ServiceUnavailableException;
import kz.damdi.order.api.dto.RateDishesRequest.Rating;
import kz.damdi.order.api.dto.RateDishesRequest;
import kz.damdi.order.client.RestaurantClient;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.domain.Actor;
import kz.damdi.order.domain.Order;
import kz.damdi.order.domain.OrderItem;
import kz.damdi.order.domain.OrderStatus;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.repository.DishRatings;
import kz.damdi.order.repository.OrderRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;

class RatingServiceTest {

    private static final Instant DELIVERED = Instant.parse("2026-12-01T12:00:00Z");
    private static final UUID SAMSA = UUID.randomUUID();
    private static final UUID TEA = UUID.randomUUID();

    private final OrderRepository orders = mock(OrderRepository.class);
    private final DishRatings ratings = mock(DishRatings.class);
    private final RestaurantClient restaurants = mock(RestaurantClient.class);
    private final UUID customerId = UUID.randomUUID();
    private final CurrentUser customer = new CurrentUser(customerId.toString(), Roles.CUSTOMER, null, null);
    private Order order;

    @BeforeEach
    void setUp() {
        order = Order.create(customerId, new Order.Pickup(UUID.randomUUID(), "Tandyr & Co", "addr", 51.1, 71.4, 15),
            new Order.Dropoff("home", 51.15, 71.43, null),
            List.of(new OrderItem(SAMSA, "Beef samsa", 90000, 2), new OrderItem(TEA, "Black tea pot", 80000, 1)),
            50000, new Actor(customerId.toString(), Roles.CUSTOMER, customerId, null, null), DELIVERED.minusSeconds(3600));
        when(orders.findById(order.getId())).thenReturn(Optional.of(order));
        when(ratings.forOrder(order.getId())).thenReturn(Map.of());
        when(ratings.totals(any())).thenReturn(new DishRatings.Totals(4, new BigDecimal("4.50")));
    }

    private void deliver() {
        order.force(OrderStatus.DELIVERED, new Actor("admin", Roles.ADMIN, UUID.randomUUID(), null, null), "test", DELIVERED);
    }

    private RatingService at(Instant now) {
        return new RatingService(orders, ratings, restaurants, Clock.fixed(now, ZoneOffset.UTC));
    }

    private static RateDishesRequest rate(Rating... r) {
        return new RateDishesRequest(List.of(r));
    }

    private static void assertStatus(Runnable call, HttpStatus status) {
        assertThatThrownBy(call::run).isInstanceOfSatisfying(ApiException.class,
            e -> assertThat(e.getStatusCode()).isEqualTo(status));
    }

    @Test
    void aDeliveredOrderIsRatedAndTheDishTotalsGoToRestaurantService() {
        deliver();
        var form = at(DELIVERED.plus(Duration.ofHours(1))).rate(order.getId(), rate(new Rating(SAMSA, 5)), customer);
        verify(ratings).insert(order.getId(), SAMSA, customerId, order.getRestaurantId(), 5, DELIVERED.plus(Duration.ofHours(1)));
        verify(restaurants).setDishRating(SAMSA, 4, new BigDecimal("4.50"));   // totals, not "+1"
        assertThat(form.dishes()).extracting(d -> d.name()).containsExactly("Beef samsa", "Black tea pot");
    }

    @Test
    void notYetDeliveredOrTooLateIsRefused() {
        assertStatus(() -> at(DELIVERED).rate(order.getId(), rate(new Rating(SAMSA, 5)), customer), HttpStatus.BAD_REQUEST);
        deliver();
        assertStatus(() -> at(DELIVERED.plus(Duration.ofDays(15))).rate(order.getId(), rate(new Rating(SAMSA, 5)), customer),
            HttpStatus.BAD_REQUEST);
        verify(ratings, never()).insert(any(), any(), any(), any(), anyInt(), any());
    }

    @Test
    void someoneElsesOrderLooksLikeNoOrderAtAll() {
        deliver();
        CurrentUser other = new CurrentUser(UUID.randomUUID().toString(), Roles.CUSTOMER, null, null);
        assertStatus(() -> at(DELIVERED).rate(order.getId(), rate(new Rating(SAMSA, 1)), other), HttpStatus.NOT_FOUND);
        assertStatus(() -> at(DELIVERED).get(order.getId(), other), HttpStatus.NOT_FOUND);
    }

    @Test
    void dishesOutsideTheOrderTwiceInOneRequestOrAlreadyRatedAreRefused() {
        deliver();
        RatingService service = at(DELIVERED);
        assertStatus(() -> service.rate(order.getId(), rate(new Rating(UUID.randomUUID(), 5)), customer), HttpStatus.BAD_REQUEST);
        assertStatus(() -> service.rate(order.getId(), rate(new Rating(SAMSA, 5), new Rating(SAMSA, 1)), customer),
            HttpStatus.BAD_REQUEST);
        when(ratings.forOrder(order.getId())).thenReturn(Map.of(SAMSA, 4));
        assertStatus(() -> service.rate(order.getId(), rate(new Rating(SAMSA, 1)), customer), HttpStatus.CONFLICT);
        verify(ratings, never()).insert(any(), any(), any(), any(), anyInt(), any());
    }

    @Test
    void theSameFormSentTwiceAtOnceGets409FromTheDatabaseKey() {
        deliver();
        doThrow(new DuplicateKeyException("pk")).when(ratings).insert(any(), any(), any(), any(), anyInt(), any());
        assertStatus(() -> at(DELIVERED).rate(order.getId(), rate(new Rating(SAMSA, 5)), customer), HttpStatus.CONFLICT);
    }

    @Test
    void restaurantServiceDownMeans503SoTheRatingRollsBack() {
        deliver();
        doThrow(new ServiceUnavailableException("down")).when(restaurants).setDishRating(any(), anyInt(), any());
        assertThatThrownBy(() -> at(DELIVERED).rate(order.getId(), rate(new Rating(SAMSA, 5)), customer))
            .isInstanceOf(ServiceUnavailableException.class);
    }

    @Test
    void theFormSaysWhetherTheCustomerCanStillRate() {
        assertThat(at(DELIVERED).get(order.getId(), customer).canRate()).isFalse();             // not delivered
        deliver();
        var open = at(DELIVERED.plus(Duration.ofDays(13))).get(order.getId(), customer);
        assertThat(open.canRate()).isTrue();
        assertThat(open.rateUntil()).isEqualTo(DELIVERED.plus(Duration.ofDays(14)));
        assertThat(at(DELIVERED.plus(Duration.ofDays(15))).get(order.getId(), customer).canRate()).isFalse();
        when(ratings.forOrder(order.getId())).thenReturn(Map.of(SAMSA, 5, TEA, 3));
        var done = at(DELIVERED).get(order.getId(), customer);
        assertThat(done.canRate()).isFalse();                                                   // all rated
        assertThat(done.dishes()).extracting(d -> d.stars()).containsExactly(5, 3);
    }

    @Test
    void toRateListsOnlyDeliveredOrdersWithSomethingLeftToRate() {
        Order notDelivered = Order.create(customerId, new Order.Pickup(UUID.randomUUID(), "X", "a", 51.1, 71.4, 15),
            new Order.Dropoff("home", 51.15, 71.43, null), List.of(new OrderItem(SAMSA, "Beef samsa", 90000, 1)),
            50000, new Actor(customerId.toString(), Roles.CUSTOMER, customerId, null, null), DELIVERED);
        deliver();
        when(orders.findByCustomerIdOrderByCreatedAtDesc(any(), any())).thenReturn(List.of(notDelivered, order));
        assertThat(at(DELIVERED).toRate(customer)).extracting(d -> d.orderId()).containsExactly(order.getId());
    }
}

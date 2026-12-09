package kz.damdi.order.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.dto.DishRatingsDto;
import kz.damdi.order.api.dto.RateDishesRequest;
import kz.damdi.order.client.RestaurantClient;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.domain.Order;
import kz.damdi.order.domain.OrderItem;
import kz.damdi.order.repository.DishRatings;
import kz.damdi.order.repository.OrderRepository;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.data.domain.PageRequest;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * "How was the food?": 1-5 stars per dish, by the order's customer, once the order is delivered
 * and for {@link #WINDOW} after that. Ratings are final (no edits), so a dish's count only grows.
 * After saving, the dish's new totals go to restaurant-service, which shows them on the menu.
 */
@Service
public class RatingService {

    /** How long after delivery the customer may rate (and is asked to). */
    public static final Duration WINDOW = Duration.ofDays(14);
    private static final int RECENT_ORDERS = 20;   // "to rate" looks at this many latest orders

    private final OrderRepository orders;
    private final DishRatings ratings;
    private final RestaurantClient restaurantClient;
    private final Clock clock;

    public RatingService(OrderRepository orders, DishRatings ratings, RestaurantClient restaurantClient, Clock clock) {
        this.orders = orders;
        this.ratings = ratings;
        this.restaurantClient = restaurantClient;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public DishRatingsDto get(UUID orderId, CurrentUser customer) {
        return form(ownOrder(orderId, customer));
    }

    /** Recently delivered orders with at least one dish still to rate, newest first. */
    @Transactional(readOnly = true)
    public List<DishRatingsDto> toRate(CurrentUser customer) {
        return orders.findByCustomerIdOrderByCreatedAtDesc(customer.userId(), PageRequest.of(0, RECENT_ORDERS))
            .stream()
            .filter(o -> o.deliveredAt().isPresent())
            .map(this::form)
            .filter(DishRatingsDto::canRate)
            .toList();
    }

    @Transactional
    public DishRatingsDto rate(UUID orderId, RateDishesRequest req, CurrentUser customer) {
        Order order = ownOrder(orderId, customer);
        Instant now = clock.instant();
        Instant delivered = order.deliveredAt()
            .orElseThrow(() -> ApiException.badRequest("You can rate the food once the order is delivered."));
        if (now.isAfter(delivered.plus(WINDOW))) {
            throw ApiException.badRequest("Orders can be rated for " + WINDOW.toDays() + " days after delivery.");
        }
        Set<UUID> inOrder = new HashSet<>(order.getItems().stream().map(OrderItem::getMenuItemId).toList());
        Map<UUID, Integer> already = ratings.forOrder(orderId);
        Set<UUID> seen = new HashSet<>();
        for (var r : req.ratings()) {
            if (!inOrder.contains(r.menuItemId())) {
                throw ApiException.badRequest("This dish is not part of the order.");
            }
            if (!seen.add(r.menuItemId())) {
                throw ApiException.badRequest("Each dish can be rated once.");
            }
            if (already.containsKey(r.menuItemId())) {
                throw ApiException.conflict("You have already rated this dish for this order.");
            }
        }
        try {
            for (var r : req.ratings()) {
                ratings.insert(orderId, r.menuItemId(), customer.userId(), order.getRestaurantId(), r.stars(), now);
            }
        } catch (DuplicateKeyException e) {   // the same form sent twice at the same moment
            throw ApiException.conflict("You have already rated this dish for this order.");
        }
        // Totals include the rows just inserted (same transaction). If restaurant-service does not
        // answer, this throws and the ratings roll back: the customer can simply send them again.
        for (var r : req.ratings()) {
            DishRatings.Totals totals = ratings.totals(r.menuItemId());
            restaurantClient.setDishRating(r.menuItemId(), totals.count(), totals.average());
        }
        return form(order);
    }

    private DishRatingsDto form(Order order) {
        Map<UUID, Integer> stars = ratings.forOrder(order.getId());
        Map<UUID, String> dishes = new LinkedHashMap<>();   // one row per dish, even if ordered in two lines
        order.getItems().forEach(i -> dishes.putIfAbsent(i.getMenuItemId(), i.getName()));
        Instant delivered = order.deliveredAt().orElse(null);
        Instant until = delivered == null ? null : delivered.plus(WINDOW);
        boolean canRate = until != null && !clock.instant().isAfter(until) && !stars.keySet().containsAll(dishes.keySet());
        return new DishRatingsDto(order.getId(), order.getRestaurantName(), delivered, until, canRate,
            dishes.entrySet().stream()
                .map(e -> new DishRatingsDto.Dish(e.getKey(), e.getValue(), stars.get(e.getKey())))
                .toList());
    }

    private Order ownOrder(UUID orderId, CurrentUser customer) {
        return orders.findById(orderId)
            .filter(o -> o.getCustomerId().equals(customer.userId()))
            .orElseThrow(() -> ApiException.notFound("Order"));   // 404 for someone else's order, as elsewhere
    }
}

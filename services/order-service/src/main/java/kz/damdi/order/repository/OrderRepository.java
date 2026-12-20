package kz.damdi.order.repository;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.order.domain.Order;
import kz.damdi.order.domain.OrderStatus;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.JpaSpecificationExecutor;

public interface OrderRepository extends JpaRepository<Order, UUID>, JpaSpecificationExecutor<Order> {

    Optional<Order> findByCustomerIdAndCheckoutId(UUID customerId, UUID checkoutId);

    List<Order> findByCustomerIdOrderByCreatedAtDesc(UUID customerId, Pageable page);

    List<Order> findByRestaurantIdAndStatusInOrderByCreatedAtAsc(UUID restaurantId, Collection<OrderStatus> statuses);

    List<Order> findByRestaurantIdOrderByCreatedAtDesc(UUID restaurantId, Pageable page);

    List<Order> findByCourierIdAndStatusInOrderByCreatedAtAsc(UUID courierId, Collection<OrderStatus> statuses);

    List<Order> findByCourierIdOrderByCreatedAtDesc(UUID courierId, Pageable page);

    /** Orders a courier can claim: accepted by the restaurant, not picked up, no courier yet. */
    List<Order> findByCourierIdIsNullAndStatusInOrderByCreatedAtAsc(Collection<OrderStatus> statuses);

    // ---- building blocks for the admin filter (combined in OrderService) ----

    static Specification<Order> hasStatus(OrderStatus status) {
        return (root, query, cb) -> cb.equal(root.get("status"), status);
    }

    static Specification<Order> hasRestaurant(UUID restaurantId) {
        return (root, query, cb) -> cb.equal(root.get("restaurantId"), restaurantId);
    }
}

package kz.damdi.courier.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.courier.domain.Assignment;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AssignmentRepository extends JpaRepository<Assignment, UUID> {

    /** The order's current courier (at most one: unique index on order_id WHERE released_at IS NULL). */
    Optional<Assignment> findByOrderIdAndReleasedAtIsNull(UUID orderId);

    default Optional<Assignment> current(UUID orderId) {
        return findByOrderIdAndReleasedAtIsNull(orderId);
    }

    /** Every courier the order had, oldest first (admin view). */
    List<Assignment> findByOrderIdOrderByAssignedAtAsc(UUID orderId);
}

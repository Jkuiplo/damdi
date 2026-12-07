package kz.damdi.courier.repository;

import java.util.Optional;
import java.util.UUID;
import kz.damdi.courier.domain.Assignment;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AssignmentRepository extends JpaRepository<Assignment, UUID> {

    Optional<Assignment> findByOrderId(UUID orderId);
}

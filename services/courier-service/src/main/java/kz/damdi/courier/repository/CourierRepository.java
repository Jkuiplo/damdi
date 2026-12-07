package kz.damdi.courier.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.courier.domain.Courier;
import org.springframework.data.jpa.repository.JpaRepository;

public interface CourierRepository extends JpaRepository<Courier, UUID> {

    Optional<Courier> findByUserId(UUID userId);

    List<Courier> findAllByOrderByNameAsc();
}

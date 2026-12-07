package kz.damdi.courier.repository;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.courier.domain.DeliveryPhoto;
import org.springframework.data.jpa.repository.JpaRepository;

public interface DeliveryPhotoRepository extends JpaRepository<DeliveryPhoto, UUID> {

    Optional<DeliveryPhoto> findByObjectKey(String objectKey);

    List<DeliveryPhoto> findByOrderIdOrderByCreatedAtDesc(UUID orderId);
}

package kz.damdi.courier.repository;

import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.courier.domain.DeliveryPhoto;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;

public interface DeliveryPhotoRepository extends JpaRepository<DeliveryPhoto, UUID> {

    @Modifying
    @Query(value = """
        UPDATE delivery_photos SET status = 'REJECTED', reason = 'Upload or verification timed out. Please retry.'
        WHERE status = 'PENDING' AND created_at < ?1
        """, nativeQuery = true)
    int expirePending(Instant cutoff);

    @Query(value = "SELECT id FROM assignments WHERE order_id = ?1 AND released_at IS NULL FOR UPDATE", nativeQuery = true)
    UUID lockDelivery(UUID orderId);

    boolean existsByOrderIdAndStatus(UUID orderId, kz.damdi.courier.domain.PhotoStatus status);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    Optional<DeliveryPhoto> findByObjectKey(String objectKey);

    List<DeliveryPhoto> findByOrderIdOrderByCreatedAtDesc(UUID orderId);
}

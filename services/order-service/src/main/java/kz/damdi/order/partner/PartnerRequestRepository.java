package kz.damdi.order.partner;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface PartnerRequestRepository extends JpaRepository<PartnerRequest, UUID> {

    Page<PartnerRequest> findByStatusOrderByCreatedAtDesc(PartnerRequestStatus status, Pageable page);

    Page<PartnerRequest> findAllByOrderByCreatedAtDesc(Pageable page);

    long countByIpHashAndCreatedAtAfter(String ipHash, Instant since);

    @Query("SELECT p.status, count(p) FROM PartnerRequest p GROUP BY p.status")
    List<Object[]> countByStatus();
}

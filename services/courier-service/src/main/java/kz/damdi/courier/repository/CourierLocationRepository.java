package kz.damdi.courier.repository;

import java.time.Instant;
import java.util.UUID;
import kz.damdi.courier.domain.CourierLocation;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface CourierLocationRepository extends JpaRepository<CourierLocation, UUID> {

    /**
     * Insert-or-update in one statement (standard PostgreSQL ON CONFLICT, no extension).
     * Called every few seconds per courier, so it should be a single cheap query.
     */
    @Modifying
    @Query(value = """
        INSERT INTO courier_locations (courier_id, lat, lng, heading, updated_at)
        VALUES (:courierId, :lat, :lng, :heading, :at)
        ON CONFLICT (courier_id) DO UPDATE
           SET lat = EXCLUDED.lat, lng = EXCLUDED.lng, heading = EXCLUDED.heading, updated_at = EXCLUDED.updated_at
        """, nativeQuery = true)
    void upsert(@Param("courierId") UUID courierId, @Param("lat") double lat, @Param("lng") double lng,
                @Param("heading") Double heading, @Param("at") Instant at);
}

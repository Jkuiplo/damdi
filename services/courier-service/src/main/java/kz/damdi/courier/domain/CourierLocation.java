package kz.damdi.courier.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

/** Latest known position of a courier. Written with an SQL upsert (see CourierLocationRepository). */
@Entity
@Table(name = "courier_locations")
public class CourierLocation {

    @Id
    @Column(name = "courier_id")
    private UUID courierId;
    private double lat;
    private double lng;
    private Double heading;
    @Column(name = "updated_at")
    private Instant updatedAt;

    protected CourierLocation() {
    }

    public UUID getCourierId() { return courierId; }
    public double getLat() { return lat; }
    public double getLng() { return lng; }
    public Double getHeading() { return heading; }
    public Instant getUpdatedAt() { return updatedAt; }
}

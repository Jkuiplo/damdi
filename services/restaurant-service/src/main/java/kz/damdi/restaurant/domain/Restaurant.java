package kz.damdi.restaurant.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "restaurants")
public class Restaurant {

    @Id
    private UUID id;
    private String name;
    private String description;
    private String cuisine;
    private String address;
    private double lat;
    private double lng;
    @Column(name = "image_url")
    private String imageUrl;
    @Column(name = "avg_prep_minutes")
    private int avgPrepMinutes;
    private boolean active;
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;

    protected Restaurant() {
        // for JPA
    }

    public Restaurant(String name, String cuisine, String address, double lat, double lng) {
        this.id = UUID.randomUUID();
        this.name = name;
        this.cuisine = cuisine;
        this.address = address;
        this.lat = lat;
        this.lng = lng;
        this.avgPrepMinutes = 20;
        this.active = true;
        this.createdAt = Instant.now();
    }

    public UUID getId() { return id; }
    public String getName() { return name; }
    public String getDescription() { return description; }
    public String getCuisine() { return cuisine; }
    public String getAddress() { return address; }
    public double getLat() { return lat; }
    public double getLng() { return lng; }
    public String getImageUrl() { return imageUrl; }
    public int getAvgPrepMinutes() { return avgPrepMinutes; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }

    public void setName(String name) { this.name = name; }
    public void setDescription(String description) { this.description = description; }
    public void setCuisine(String cuisine) { this.cuisine = cuisine; }
    public void setAddress(String address) { this.address = address; }
    public void setLat(double lat) { this.lat = lat; }
    public void setLng(double lng) { this.lng = lng; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }
    public void setAvgPrepMinutes(int avgPrepMinutes) { this.avgPrepMinutes = avgPrepMinutes; }
    public void setActive(boolean active) { this.active = active; }
}

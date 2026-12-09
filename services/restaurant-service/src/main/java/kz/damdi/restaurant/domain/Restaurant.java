package kz.damdi.restaurant.domain;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.FetchType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.List;
import java.util.UUID;
import org.hibernate.annotations.BatchSize;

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
    /** Key of the uploaded picture in the image bucket; wins over imageUrl when set. */
    @Column(name = "image_key")
    private String imageKey;
    @Column(name = "avg_prep_minutes")
    private int avgPrepMinutes;
    private boolean active;
    private String phone;
    /** The owner's pause button; see V2 migration for how it differs from active. */
    @Column(name = "accepting_orders")
    private boolean acceptingOrders;
    @Column(name = "created_at", updatable = false)
    private Instant createdAt;
    @Column(name = "updated_at")
    private Instant updatedAt;

    // Loaded with the restaurant (DTOs are built outside the transaction); BatchSize makes a
    // list of restaurants cost one extra query, not one per restaurant.
    @ElementCollection(fetch = FetchType.EAGER)
    @CollectionTable(name = "opening_hours", joinColumns = @JoinColumn(name = "restaurant_id"))
    @BatchSize(size = 100)
    private List<OpeningHours> openingHours = new ArrayList<>();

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
        this.acceptingOrders = true;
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
    public String getImageKey() { return imageKey; }
    public int getAvgPrepMinutes() { return avgPrepMinutes; }
    public boolean isActive() { return active; }
    public Instant getCreatedAt() { return createdAt; }
    public String getPhone() { return phone; }
    public boolean isAcceptingOrders() { return acceptingOrders; }
    public Instant getUpdatedAt() { return updatedAt; }

    /** Monday first. */
    public List<OpeningHours> getOpeningHours() {
        return openingHours.stream().sorted(Comparator.comparing(OpeningHours::getDay)).toList();
    }

    /** The whole week at once; an empty list = no fixed hours (always open). */
    public void replaceOpeningHours(List<OpeningHours> week) {
        openingHours.clear();
        openingHours.addAll(week);
    }

    public void setName(String name) { this.name = name; }
    public void setDescription(String description) { this.description = description; }
    public void setCuisine(String cuisine) { this.cuisine = cuisine; }
    public void setAddress(String address) { this.address = address; }
    public void setLat(double lat) { this.lat = lat; }
    public void setLng(double lng) { this.lng = lng; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }
    public void setImageKey(String imageKey) { this.imageKey = imageKey; }
    public void setAvgPrepMinutes(int avgPrepMinutes) { this.avgPrepMinutes = avgPrepMinutes; }
    public void setActive(boolean active) { this.active = active; }
    public void setPhone(String phone) { this.phone = phone; }
    public void setAcceptingOrders(boolean acceptingOrders) { this.acceptingOrders = acceptingOrders; }
    public void touch(Instant now) { this.updatedAt = now; }
}

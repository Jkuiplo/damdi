package kz.damdi.restaurant.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

@Entity
@Table(name = "menu_categories")
public class MenuCategory {

    @Id
    private UUID id;
    // Plain id instead of a @ManyToOne relation: simpler queries, no lazy-loading surprises.
    @Column(name = "restaurant_id", updatable = false)
    private UUID restaurantId;
    private String name;
    private int position;

    protected MenuCategory() {
    }

    public MenuCategory(UUID restaurantId, String name, int position) {
        this.id = UUID.randomUUID();
        this.restaurantId = restaurantId;
        this.name = name;
        this.position = position;
    }

    public UUID getId() { return id; }
    public UUID getRestaurantId() { return restaurantId; }
    public String getName() { return name; }
    public int getPosition() { return position; }

    public void setName(String name) { this.name = name; }
    public void setPosition(int position) { this.position = position; }
}

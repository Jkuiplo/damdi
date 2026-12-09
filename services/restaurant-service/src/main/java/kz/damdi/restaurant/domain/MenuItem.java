package kz.damdi.restaurant.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.UUID;

@Entity
@Table(name = "menu_items")
public class MenuItem {

    @Id
    private UUID id;
    @Column(name = "restaurant_id", updatable = false)
    private UUID restaurantId;
    @Column(name = "category_id")
    private UUID categoryId;
    private String name;
    private String description;
    /** Price in minor currency units (tiyn), never a floating-point number. */
    @Column(name = "price_minor")
    private long priceMinor;
    @Column(name = "image_url")
    private String imageUrl;
    /** Key of the uploaded picture in the image bucket; wins over imageUrl when set. */
    @Column(name = "image_key")
    private String imageKey;
    private boolean available;

    protected MenuItem() {
    }

    public MenuItem(UUID restaurantId, UUID categoryId, String name, long priceMinor) {
        this.id = UUID.randomUUID();
        this.restaurantId = restaurantId;
        this.categoryId = categoryId;
        this.name = name;
        this.priceMinor = priceMinor;
        this.available = true;
    }

    public UUID getId() { return id; }
    public UUID getRestaurantId() { return restaurantId; }
    public UUID getCategoryId() { return categoryId; }
    public String getName() { return name; }
    public String getDescription() { return description; }
    public long getPriceMinor() { return priceMinor; }
    public String getImageUrl() { return imageUrl; }
    public String getImageKey() { return imageKey; }
    public boolean isAvailable() { return available; }

    public void setCategoryId(UUID categoryId) { this.categoryId = categoryId; }
    public void setName(String name) { this.name = name; }
    public void setDescription(String description) { this.description = description; }
    public void setPriceMinor(long priceMinor) { this.priceMinor = priceMinor; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }
    public void setImageKey(String imageKey) { this.imageKey = imageKey; }
    public void setAvailable(boolean available) { this.available = available; }
}

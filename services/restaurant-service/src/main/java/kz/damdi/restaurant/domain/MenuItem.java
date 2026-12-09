package kz.damdi.restaurant.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.math.BigDecimal;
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
    // Nutrition per portion, all optional.
    @Column(name = "weight_grams")
    private Integer weightGrams;
    private Integer kcal;
    @Column(name = "protein_g")
    private Integer proteinG;
    @Column(name = "fat_g")
    private Integer fatG;
    @Column(name = "carbs_g")
    private Integer carbsG;
    /** Totals sent by order-service, which keeps the ratings themselves. */
    @Column(name = "rating_count")
    private int ratingCount;
    @Column(name = "rating_average", precision = 3, scale = 2)
    private BigDecimal ratingAverage;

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
    public Integer getWeightGrams() { return weightGrams; }
    public Integer getKcal() { return kcal; }
    public Integer getProteinG() { return proteinG; }
    public Integer getFatG() { return fatG; }
    public Integer getCarbsG() { return carbsG; }
    public int getRatingCount() { return ratingCount; }
    public BigDecimal getRatingAverage() { return ratingAverage; }

    public void setCategoryId(UUID categoryId) { this.categoryId = categoryId; }
    public void setName(String name) { this.name = name; }
    public void setDescription(String description) { this.description = description; }
    public void setPriceMinor(long priceMinor) { this.priceMinor = priceMinor; }
    public void setImageUrl(String imageUrl) { this.imageUrl = imageUrl; }
    public void setImageKey(String imageKey) { this.imageKey = imageKey; }
    public void setAvailable(boolean available) { this.available = available; }

    public void setNutrition(Integer weightGrams, Integer kcal, Integer proteinG, Integer fatG, Integer carbsG) {
        this.weightGrams = weightGrams;
        this.kcal = kcal;
        this.proteinG = proteinG;
        this.fatG = fatG;
        this.carbsG = carbsG;
    }

    /**
     * Applies totals from order-service unless they are older than what we have. Ratings are
     * never edited or deleted, so the count only grows: a smaller count is a late or repeated
     * call. Returns whether anything changed.
     */
    public boolean applyRating(int count, BigDecimal average) {
        if (count < ratingCount) {
            return false;
        }
        this.ratingCount = count;
        this.ratingAverage = count == 0 ? null : average;
        return true;
    }
}

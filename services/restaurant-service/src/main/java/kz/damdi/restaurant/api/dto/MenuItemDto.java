package kz.damdi.restaurant.api.dto;

import java.util.UUID;
import kz.damdi.restaurant.domain.MenuItem;

/** imageUrl: a short-lived presigned link for an uploaded picture (phase 3), else the old external link. */
/** nutrition and rating: added for the dish details (additive). nutrition is null when nothing was given. */
public record MenuItemDto(UUID id, UUID categoryId, String name, String description,
                          long priceMinor, String imageUrl, boolean available,
                          NutritionDto nutrition, RatingDto rating) {

    public static MenuItemDto from(MenuItem i, String imageUrl) {
        return new MenuItemDto(i.getId(), i.getCategoryId(), i.getName(), i.getDescription(),
            i.getPriceMinor(), imageUrl, i.isAvailable(), nutrition(i),
            RatingDto.of(i.getRatingCount(), i.getRatingAverage()));
    }

    private static NutritionDto nutrition(MenuItem i) {
        NutritionDto n = new NutritionDto(i.getWeightGrams(), i.getKcal(), i.getProteinG(), i.getFatG(), i.getCarbsG());
        return n.equals(new NutritionDto(null, null, null, null, null)) ? null : n;
    }
}

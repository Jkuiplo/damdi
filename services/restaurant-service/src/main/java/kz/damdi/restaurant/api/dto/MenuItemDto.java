package kz.damdi.restaurant.api.dto;

import java.util.UUID;
import kz.damdi.restaurant.domain.MenuItem;

/** imageUrl: a short-lived presigned link for an uploaded picture (phase 3), else the old external link. */
public record MenuItemDto(UUID id, UUID categoryId, String name, String description,
                          long priceMinor, String imageUrl, boolean available) {

    public static MenuItemDto from(MenuItem i, String imageUrl) {
        return new MenuItemDto(i.getId(), i.getCategoryId(), i.getName(), i.getDescription(),
            i.getPriceMinor(), imageUrl, i.isAvailable());
    }
}

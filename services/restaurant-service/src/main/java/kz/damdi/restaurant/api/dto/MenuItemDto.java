package kz.damdi.restaurant.api.dto;

import java.util.UUID;
import kz.damdi.restaurant.domain.MenuItem;

public record MenuItemDto(UUID id, UUID categoryId, String name, String description,
                          long priceMinor, String imageUrl, boolean available) {

    public static MenuItemDto from(MenuItem i) {
        return new MenuItemDto(i.getId(), i.getCategoryId(), i.getName(), i.getDescription(),
            i.getPriceMinor(), i.getImageUrl(), i.isAvailable());
    }
}

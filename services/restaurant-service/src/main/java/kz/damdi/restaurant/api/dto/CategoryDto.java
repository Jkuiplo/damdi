package kz.damdi.restaurant.api.dto;

import java.util.List;
import java.util.UUID;
import kz.damdi.restaurant.domain.MenuCategory;

public record CategoryDto(UUID id, String name, int position, List<MenuItemDto> items) {

    public static CategoryDto from(MenuCategory c, List<MenuItemDto> items) {
        return new CategoryDto(c.getId(), c.getName(), c.getPosition(), items);
    }
}

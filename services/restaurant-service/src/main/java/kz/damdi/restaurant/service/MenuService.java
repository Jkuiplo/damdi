package kz.damdi.restaurant.service;

import java.util.Collection;
import java.util.List;
import java.util.UUID;
import kz.damdi.restaurant.api.ApiException;
import kz.damdi.restaurant.api.dto.CategoryRequest;
import kz.damdi.restaurant.api.dto.MenuItemRequest;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.domain.MenuCategory;
import kz.damdi.restaurant.domain.MenuItem;
import kz.damdi.restaurant.repository.MenuCategoryRepository;
import kz.damdi.restaurant.repository.MenuItemRepository;
import kz.damdi.restaurant.repository.RestaurantRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class MenuService {

    private final RestaurantRepository restaurants;
    private final MenuCategoryRepository categories;
    private final MenuItemRepository items;

    public MenuService(RestaurantRepository restaurants, MenuCategoryRepository categories, MenuItemRepository items) {
        this.restaurants = restaurants;
        this.categories = categories;
        this.items = items;
    }

    public record Menu(List<MenuCategory> categories, List<MenuItem> items) {
    }

    @Transactional(readOnly = true)
    public Menu getMenu(UUID restaurantId) {
        requireRestaurant(restaurantId);
        return new Menu(
            categories.findByRestaurantIdOrderByPositionAscNameAsc(restaurantId),
            items.findByRestaurantIdOrderByNameAsc(restaurantId));
    }

    // ---- categories ----

    @Transactional
    public MenuCategory createCategory(UUID restaurantId, CategoryRequest req, CurrentUser user) {
        requireManage(user, restaurantId);
        requireRestaurant(restaurantId);
        return categories.save(new MenuCategory(restaurantId, req.name(), req.position()));
    }

    @Transactional
    public MenuCategory updateCategory(UUID restaurantId, UUID categoryId, CategoryRequest req, CurrentUser user) {
        requireManage(user, restaurantId);
        MenuCategory c = category(restaurantId, categoryId);
        c.setName(req.name());
        c.setPosition(req.position());
        return c;
    }

    @Transactional
    public void deleteCategory(UUID restaurantId, UUID categoryId, CurrentUser user) {
        requireManage(user, restaurantId);
        MenuCategory c = category(restaurantId, categoryId);
        if (items.existsByCategoryId(categoryId)) {
            throw ApiException.conflict("Move or delete the category's items first");
        }
        categories.delete(c);
    }

    // ---- items ----

    @Transactional
    public MenuItem createItem(UUID restaurantId, MenuItemRequest req, CurrentUser user) {
        requireManage(user, restaurantId);
        category(restaurantId, req.categoryId()); // the category must belong to this restaurant
        MenuItem item = new MenuItem(restaurantId, req.categoryId(), req.name(), req.priceMinor());
        apply(item, req);
        return items.save(item);
    }

    @Transactional
    public MenuItem updateItem(UUID restaurantId, UUID itemId, MenuItemRequest req, CurrentUser user) {
        requireManage(user, restaurantId);
        category(restaurantId, req.categoryId());
        MenuItem item = item(restaurantId, itemId);
        apply(item, req);
        return item;
    }

    @Transactional
    public MenuItem setAvailable(UUID restaurantId, UUID itemId, boolean available, CurrentUser user) {
        if (!RestaurantAccess.canToggleAvailability(user, restaurantId)) {
            throw ApiException.forbidden("You can only change items of your own restaurant");
        }
        MenuItem item = item(restaurantId, itemId);
        item.setAvailable(available);
        return item;
    }

    @Transactional
    public void deleteItem(UUID restaurantId, UUID itemId, CurrentUser user) {
        requireManage(user, restaurantId);
        items.delete(item(restaurantId, itemId));
    }

    /** For order-service: current names and prices of the items being ordered. */
    @Transactional(readOnly = true)
    public List<MenuItem> findItems(UUID restaurantId, Collection<UUID> itemIds) {
        return items.findByRestaurantIdAndIdIn(restaurantId, itemIds);
    }

    // ---- helpers ----

    private static void apply(MenuItem item, MenuItemRequest req) {
        item.setCategoryId(req.categoryId());
        item.setName(req.name());
        item.setDescription(req.description());
        item.setPriceMinor(req.priceMinor());
        item.setImageUrl(req.imageUrl());
        if (req.available() != null) {
            item.setAvailable(req.available());
        }
    }

    private static void requireManage(CurrentUser user, UUID restaurantId) {
        if (!RestaurantAccess.canManage(user, restaurantId)) {
            throw ApiException.forbidden("You can only edit your own restaurant's menu");
        }
    }

    private void requireRestaurant(UUID restaurantId) {
        if (!restaurants.existsById(restaurantId)) {
            throw ApiException.notFound("Restaurant");
        }
    }

    // Lookups always filter by restaurant too, so ids from another restaurant are "not found".
    private MenuCategory category(UUID restaurantId, UUID categoryId) {
        return categories.findById(categoryId)
            .filter(c -> c.getRestaurantId().equals(restaurantId))
            .orElseThrow(() -> ApiException.notFound("Category"));
    }

    private MenuItem item(UUID restaurantId, UUID itemId) {
        return items.findById(itemId)
            .filter(i -> i.getRestaurantId().equals(restaurantId))
            .orElseThrow(() -> ApiException.notFound("Menu item"));
    }
}

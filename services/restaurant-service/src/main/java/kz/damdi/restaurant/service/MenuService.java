package kz.damdi.restaurant.service;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import kz.damdi.restaurant.api.ApiException;
import kz.damdi.restaurant.api.dto.CategoryRequest;
import kz.damdi.restaurant.api.dto.MenuItemRequest;
import kz.damdi.restaurant.api.dto.NutritionDto;
import kz.damdi.restaurant.audit.AuditAction;
import kz.damdi.restaurant.audit.AuditService;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.domain.MenuCategory;
import kz.damdi.restaurant.domain.MenuItem;
import kz.damdi.restaurant.repository.MenuCategoryRepository;
import kz.damdi.restaurant.repository.MenuItemRepository;
import kz.damdi.restaurant.repository.RestaurantRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Menu categories and items. Every change is audited with the item's or category's name (menu
 * names are not personal data and keep the log readable after a delete) and, for prices, old
 * and new price. Orders keep their own copy of name and price, so editing or deleting an item
 * never changes a past order.
 */
@Service
public class MenuService {

    private final RestaurantRepository restaurants;
    private final MenuCategoryRepository categories;
    private final MenuItemRepository items;
    private final AuditService audit;

    public MenuService(RestaurantRepository restaurants, MenuCategoryRepository categories, MenuItemRepository items,
                       AuditService audit) {
        this.restaurants = restaurants;
        this.categories = categories;
        this.items = items;
        this.audit = audit;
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
        MenuCategory c = categories.save(new MenuCategory(restaurantId, req.name().trim(), req.position()));
        audit.record(user, AuditAction.CATEGORY_CREATED, AuditService.CATEGORY, c.getId(), restaurantId,
            Map.of("name", c.getName()));
        return c;
    }

    @Transactional
    public MenuCategory updateCategory(UUID restaurantId, UUID categoryId, CategoryRequest req, CurrentUser user) {
        requireManage(user, restaurantId);
        MenuCategory c = category(restaurantId, categoryId);
        List<String> changed = new ArrayList<>();
        if (!req.name().trim().equals(c.getName())) {
            changed.add("name");
        }
        if (req.position() != c.getPosition()) {
            changed.add("position");
        }
        c.setName(req.name().trim());
        c.setPosition(req.position());
        if (!changed.isEmpty()) {
            audit.record(user, AuditAction.CATEGORY_UPDATED, AuditService.CATEGORY, categoryId, restaurantId,
                Map.of("name", c.getName(), "fields", changed));
        }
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
        audit.record(user, AuditAction.CATEGORY_DELETED, AuditService.CATEGORY, categoryId, restaurantId,
            Map.of("name", c.getName()));
    }

    // ---- items ----

    @Transactional
    public MenuItem createItem(UUID restaurantId, MenuItemRequest req, CurrentUser user) {
        requireManage(user, restaurantId);
        category(restaurantId, req.categoryId()); // the category must belong to this restaurant
        MenuItem item = new MenuItem(restaurantId, req.categoryId(), req.name().trim(), req.priceMinor());
        apply(item, req);
        items.save(item);
        audit.record(user, AuditAction.ITEM_CREATED, AuditService.MENU_ITEM, item.getId(), restaurantId,
            Map.of("name", item.getName(), "price", item.getPriceMinor()));
        return item;
    }

    @Transactional
    public MenuItem updateItem(UUID restaurantId, UUID itemId, MenuItemRequest req, CurrentUser user) {
        requireManage(user, restaurantId);
        category(restaurantId, req.categoryId());
        MenuItem item = item(restaurantId, itemId);
        long priceBefore = item.getPriceMinor();
        List<String> changed = changedFields(item, req);
        apply(item, req);
        if (!changed.isEmpty()) {
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("name", item.getName());
            details.put("fields", changed);
            if (changed.contains("price")) {        // the one change people argue about later
                details.put("priceFrom", priceBefore);
                details.put("priceTo", item.getPriceMinor());
            }
            audit.record(user, AuditAction.ITEM_UPDATED, AuditService.MENU_ITEM, itemId, restaurantId, details);
        }
        return item;
    }

    @Transactional
    public MenuItem setAvailable(UUID restaurantId, UUID itemId, boolean available, CurrentUser user) {
        if (!RestaurantAccess.canToggleAvailability(user, restaurantId)) {
            throw ApiException.forbidden("You can only change items of your own restaurant");
        }
        MenuItem item = item(restaurantId, itemId);
        if (item.isAvailable() != available) {
            item.setAvailable(available);
            audit.record(user, available ? AuditAction.ITEM_BACK_IN_STOCK : AuditAction.ITEM_SOLD_OUT,
                AuditService.MENU_ITEM, itemId, restaurantId, Map.of("name", item.getName()));
        }
        return item;
    }

    @Transactional
    public void deleteItem(UUID restaurantId, UUID itemId, CurrentUser user) {
        requireManage(user, restaurantId);
        MenuItem item = item(restaurantId, itemId);
        items.delete(item);
        audit.record(user, AuditAction.ITEM_DELETED, AuditService.MENU_ITEM, itemId, restaurantId,
            Map.of("name", item.getName(), "price", item.getPriceMinor()));
    }

    /**
     * From order-service after a customer rated the dish. A deleted dish is simply skipped:
     * the rating stays in order-service. Not audited: it is not a change anyone made here.
     */
    @Transactional
    public void setRating(UUID itemId, int count, BigDecimal average) {
        items.findById(itemId).ifPresent(item -> item.applyRating(count, average));
    }

    /** For order-service: current names and prices of the items being ordered. */
    @Transactional(readOnly = true)
    public List<MenuItem> findItems(UUID restaurantId, Collection<UUID> itemIds) {
        return items.findByRestaurantIdAndIdIn(restaurantId, itemIds);
    }

    // ---- helpers ----

    private static List<String> changedFields(MenuItem item, MenuItemRequest req) {
        List<String> changed = new ArrayList<>();
        if (!req.categoryId().equals(item.getCategoryId())) {
            changed.add("category");
        }
        if (!req.name().trim().equals(item.getName())) {
            changed.add("name");
        }
        if (!Objects.equals(req.description(), item.getDescription())) {
            changed.add("description");
        }
        if (req.priceMinor() != item.getPriceMinor()) {
            changed.add("price");
        }
        if (req.imageUrl() != null && !Objects.equals(blankToNull(req.imageUrl()), item.getImageUrl())) {
            changed.add("image");
        }
        if (req.available() != null && req.available() != item.isAvailable()) {
            changed.add("available");
        }
        if (req.nutrition() != null && !req.nutrition().equals(new NutritionDto(item.getWeightGrams(), item.getKcal(),
            item.getProteinG(), item.getFatG(), item.getCarbsG()))) {
            changed.add("nutrition");
        }
        return changed;
    }

    private static void apply(MenuItem item, MenuItemRequest req) {
        item.setCategoryId(req.categoryId());
        item.setName(req.name().trim());
        item.setDescription(req.description());
        item.setPriceMinor(req.priceMinor());
        // Missing = unchanged: the app shows a presigned link in imageUrl and must not store it back.
        // Uploaded pictures go through ImageService; "" clears an old external link.
        if (req.imageUrl() != null) {
            item.setImageUrl(blankToNull(req.imageUrl()));
        }
        if (req.available() != null) {
            item.setAvailable(req.available());
        }
        if (req.nutrition() != null) {
            NutritionDto n = req.nutrition();
            item.setNutrition(n.weightGrams(), n.kcal(), n.proteinG(), n.fatG(), n.carbsG());
        }
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value.trim();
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

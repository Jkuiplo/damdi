package kz.damdi.restaurant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.math.BigDecimal;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.restaurant.api.dto.MenuItemRequest;
import kz.damdi.restaurant.api.dto.NutritionDto;
import kz.damdi.restaurant.api.dto.RatingDto;
import kz.damdi.restaurant.audit.AuditAction;
import kz.damdi.restaurant.audit.AuditService;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.config.Roles;
import kz.damdi.restaurant.domain.MenuCategory;
import kz.damdi.restaurant.domain.MenuItem;
import kz.damdi.restaurant.repository.MenuCategoryRepository;
import kz.damdi.restaurant.repository.MenuItemRepository;
import kz.damdi.restaurant.repository.RestaurantRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class MenuServiceTest {

    private final MenuCategoryRepository categories = mock(MenuCategoryRepository.class);
    private final MenuItemRepository items = mock(MenuItemRepository.class);
    private final AuditService audit = mock(AuditService.class);
    private final MenuService service = new MenuService(mock(RestaurantRepository.class), categories, items, audit);

    private final UUID restaurantId = UUID.randomUUID();
    private MenuCategory category;
    private MenuItem item;

    @BeforeEach
    void setUp() {
        category = new MenuCategory(restaurantId, "Samsa", 1);
        item = new MenuItem(restaurantId, category.getId(), "Beef samsa", 90000);
        when(categories.findById(category.getId())).thenReturn(Optional.of(category));
        when(items.findById(item.getId())).thenReturn(Optional.of(item));
    }

    private MenuItemRequest edit(String name, long price) {
        return new MenuItemRequest(category.getId(), name, null, price, null, null, null);
    }

    @Test
    void priceChangeIsAuditedWithOldAndNewPrice() {
        CurrentUser owner = new CurrentUser(UUID.randomUUID(), Roles.RESTAURANT_OWNER, restaurantId);
        service.updateItem(restaurantId, item.getId(), edit("Beef samsa", 95000), owner);
        assertThat(item.getPriceMinor()).isEqualTo(95000);
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("name", "Beef samsa");
        details.put("fields", List.of("price"));
        details.put("priceFrom", 90000L);
        details.put("priceTo", 95000L);
        verify(audit).record(owner, AuditAction.ITEM_UPDATED, AuditService.MENU_ITEM, item.getId(), restaurantId, details);
    }

    @Test
    void savingWithoutChangesWritesNoEntry() {
        CurrentUser owner = new CurrentUser(UUID.randomUUID(), Roles.RESTAURANT_OWNER, restaurantId);
        service.updateItem(restaurantId, item.getId(), edit("Beef samsa", 90000), owner);
        verify(audit, never()).record(any(), any(), any(), any(), any(), any());
    }

    @Test
    void staffPutsAnItemOnTheStopListAndItIsAuditedOnce() {
        CurrentUser staff = new CurrentUser(UUID.randomUUID(), Roles.RESTAURANT_STAFF, restaurantId);
        service.setAvailable(restaurantId, item.getId(), false, staff);
        service.setAvailable(restaurantId, item.getId(), false, staff);
        assertThat(item.isAvailable()).isFalse();
        verify(audit).record(staff, AuditAction.ITEM_SOLD_OUT, AuditService.MENU_ITEM, item.getId(), restaurantId,
            Map.of("name", "Beef samsa"));
    }

    @Test
    void deletingAnItemKeepsItsNameAndPriceInTheLog() {
        CurrentUser admin = new CurrentUser(UUID.randomUUID(), Roles.ADMIN, null);
        service.deleteItem(restaurantId, item.getId(), admin);
        verify(items).delete(item);
        verify(audit).record(admin, AuditAction.ITEM_DELETED, AuditService.MENU_ITEM, item.getId(), restaurantId,
            Map.of("name", "Beef samsa", "price", 90000L));
    }

    @Test
    void savingADishWithoutImageUrlKeepsItsPicture() {
        // the app shows a presigned link in imageUrl; it must not be stored back, so it is not sent
        item.setImageUrl("https://example.com/samsa.jpg");
        item.setImageKey("images/" + restaurantId + "/a.jpg");
        CurrentUser owner = new CurrentUser(UUID.randomUUID(), Roles.RESTAURANT_OWNER, restaurantId);
        service.updateItem(restaurantId, item.getId(), edit("Beef samsa", 90000), owner);
        assertThat(item.getImageUrl()).isEqualTo("https://example.com/samsa.jpg");
        assertThat(item.getImageKey()).isEqualTo("images/" + restaurantId + "/a.jpg");
        verify(audit, never()).record(any(), any(), any(), any(), any(), any());
    }

    @Test
    void nutritionIsKeptWhenMissingAndAuditedWhenChanged() {
        CurrentUser owner = new CurrentUser(UUID.randomUUID(), Roles.RESTAURANT_OWNER, restaurantId);
        item.setNutrition(250, 520, 18, 30, 44);
        service.updateItem(restaurantId, item.getId(), edit("Beef samsa", 90000), owner);   // no nutrition sent
        assertThat(item.getKcal()).isEqualTo(520);
        verify(audit, never()).record(any(), any(), any(), any(), any(), any());

        service.updateItem(restaurantId, item.getId(), new MenuItemRequest(category.getId(), "Beef samsa", null, 90000,
            null, null, new NutritionDto(250, 480, 18, 26, 44)), owner);
        assertThat(item.getKcal()).isEqualTo(480);
        verify(audit).record(owner, AuditAction.ITEM_UPDATED, AuditService.MENU_ITEM, item.getId(), restaurantId,
            Map.of("name", "Beef samsa", "fields", List.of("nutrition")));
    }

    @Test
    void ratingTotalsFromOrderServiceNeverGoBackwards() {
        service.setRating(item.getId(), 4, new BigDecimal("4.25"));
        service.setRating(item.getId(), 3, new BigDecimal("4.67"));   // late or repeated older call
        assertThat(item.getRatingCount()).isEqualTo(4);
        assertThat(item.getRatingAverage()).isEqualByComparingTo("4.25");
        service.setRating(item.getId(), 4, new BigDecimal("4.25"));   // the same call again: no harm
        assertThat(item.getRatingCount()).isEqualTo(4);
        service.setRating(UUID.randomUUID(), 1, BigDecimal.ONE);       // a deleted dish: skipped, no error
    }

    @Test
    void theAverageIsShownFromThreeRatingsOn() {
        assertThat(RatingDto.of(2, new BigDecimal("1.00")).average()).isNull();
        assertThat(RatingDto.of(2, new BigDecimal("1.00")).count()).isEqualTo(2);
        assertThat(RatingDto.of(3, new BigDecimal("4.33")).average()).isEqualByComparingTo("4.33");
    }
}

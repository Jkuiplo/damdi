package kz.damdi.restaurant.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import kz.damdi.restaurant.api.dto.AvailabilityRequest;
import kz.damdi.restaurant.api.dto.CategoryDto;
import kz.damdi.restaurant.api.dto.CategoryRequest;
import kz.damdi.restaurant.api.dto.MenuItemDto;
import kz.damdi.restaurant.api.dto.MenuItemRequest;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.domain.MenuItem;
import kz.damdi.restaurant.service.ImageUrls;
import kz.damdi.restaurant.service.MenuService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Menu editing. Reading the menu is GET /api/restaurants/{id}/menu. */
@RestController
@RequestMapping("/api/restaurants/{restaurantId}")
@Tag(name = "Menu management")
public class MenuController {

    private final MenuService menuService;
    private final ImageUrls imageUrls;

    public MenuController(MenuService menuService, ImageUrls imageUrls) {
        this.menuService = menuService;
        this.imageUrls = imageUrls;
    }

    @PostMapping("/categories")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN', 'RESTAURANT_OWNER')")
    @Operation(summary = "Add a menu category")
    public CategoryDto createCategory(@PathVariable UUID restaurantId, @Valid @RequestBody CategoryRequest req,
                                      @AuthenticationPrincipal Jwt jwt) {
        return CategoryDto.from(menuService.createCategory(restaurantId, req, CurrentUser.from(jwt)), List.of());
    }

    @PutMapping("/categories/{categoryId}")
    @PreAuthorize("hasAnyRole('ADMIN', 'RESTAURANT_OWNER')")
    @Operation(summary = "Rename or reorder a category")
    public CategoryDto updateCategory(@PathVariable UUID restaurantId, @PathVariable UUID categoryId,
                                      @Valid @RequestBody CategoryRequest req, @AuthenticationPrincipal Jwt jwt) {
        return CategoryDto.from(
            menuService.updateCategory(restaurantId, categoryId, req, CurrentUser.from(jwt)), List.of());
    }

    @DeleteMapping("/categories/{categoryId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('ADMIN', 'RESTAURANT_OWNER')")
    @Operation(summary = "Delete an empty category")
    public void deleteCategory(@PathVariable UUID restaurantId, @PathVariable UUID categoryId,
                               @AuthenticationPrincipal Jwt jwt) {
        menuService.deleteCategory(restaurantId, categoryId, CurrentUser.from(jwt));
    }

    @PostMapping("/items")
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasAnyRole('ADMIN', 'RESTAURANT_OWNER')")
    @Operation(summary = "Add a menu item")
    public MenuItemDto createItem(@PathVariable UUID restaurantId, @Valid @RequestBody MenuItemRequest req,
                                  @AuthenticationPrincipal Jwt jwt) {
        return dto(menuService.createItem(restaurantId, req, CurrentUser.from(jwt)));
    }

    @PutMapping("/items/{itemId}")
    @PreAuthorize("hasAnyRole('ADMIN', 'RESTAURANT_OWNER')")
    @Operation(summary = "Update a menu item. imageUrl: missing = unchanged (pictures are uploaded via .../image)")
    public MenuItemDto updateItem(@PathVariable UUID restaurantId, @PathVariable UUID itemId,
                                  @Valid @RequestBody MenuItemRequest req, @AuthenticationPrincipal Jwt jwt) {
        return dto(menuService.updateItem(restaurantId, itemId, req, CurrentUser.from(jwt)));
    }

    @PatchMapping("/items/{itemId}/availability")
    @PreAuthorize("hasAnyRole('ADMIN', 'RESTAURANT_OWNER', 'RESTAURANT_STAFF')")
    @Operation(summary = "Mark an item sold out or available (staff can do this too)")
    public MenuItemDto setAvailability(@PathVariable UUID restaurantId, @PathVariable UUID itemId,
                                       @Valid @RequestBody AvailabilityRequest req, @AuthenticationPrincipal Jwt jwt) {
        return dto(menuService.setAvailable(restaurantId, itemId, req.available(), CurrentUser.from(jwt)));
    }

    @DeleteMapping("/items/{itemId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasAnyRole('ADMIN', 'RESTAURANT_OWNER')")
    @Operation(summary = "Delete a menu item")
    public void deleteItem(@PathVariable UUID restaurantId, @PathVariable UUID itemId,
                           @AuthenticationPrincipal Jwt jwt) {
        menuService.deleteItem(restaurantId, itemId, CurrentUser.from(jwt));
    }

    private MenuItemDto dto(MenuItem item) {
        return MenuItemDto.from(item, imageUrls.url(item.getImageKey(), item.getImageUrl()));
    }
}

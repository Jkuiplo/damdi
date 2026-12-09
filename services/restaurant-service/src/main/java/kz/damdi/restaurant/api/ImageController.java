package kz.damdi.restaurant.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import kz.damdi.restaurant.api.dto.ImageRequest;
import kz.damdi.restaurant.api.dto.ImageUploadRequest;
import kz.damdi.restaurant.api.dto.ImageUploadResponse;
import kz.damdi.restaurant.api.dto.MenuItemDto;
import kz.damdi.restaurant.api.dto.RestaurantDto;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.domain.MenuItem;
import kz.damdi.restaurant.domain.Restaurant;
import kz.damdi.restaurant.service.ImageService;
import kz.damdi.restaurant.service.ImageUrls;
import kz.damdi.restaurant.service.OpenStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Restaurant and dish pictures: get an upload link, upload straight to storage, then confirm.
 * See ImageService for the checks.
 */
@RestController
@RequestMapping("/api/restaurants/{restaurantId}")
@Tag(name = "Pictures")
@PreAuthorize("hasAnyRole('ADMIN', 'RESTAURANT_OWNER')")
public class ImageController {

    private final ImageService images;
    private final ImageUrls imageUrls;
    private final OpenStatus openStatus;

    public ImageController(ImageService images, ImageUrls imageUrls, OpenStatus openStatus) {
        this.images = images;
        this.imageUrls = imageUrls;
        this.openStatus = openStatus;
    }

    @PostMapping("/images/upload-url")
    @Operation(summary = "A 5-minute link to upload one JPEG/PNG/WebP picture (admin, or the restaurant's owner)")
    public ImageUploadResponse uploadUrl(@PathVariable UUID restaurantId, @Valid @RequestBody ImageUploadRequest req,
                                         @AuthenticationPrincipal Jwt jwt) {
        return images.uploadUrl(restaurantId, req, CurrentUser.from(jwt));
    }

    @PutMapping("/image")
    @Operation(summary = "Use an uploaded picture for the restaurant")
    public RestaurantDto setRestaurantImage(@PathVariable UUID restaurantId, @Valid @RequestBody ImageRequest req,
                                            @AuthenticationPrincipal Jwt jwt) {
        return dto(images.setRestaurantImage(restaurantId, req.key(), CurrentUser.from(jwt)));
    }

    @DeleteMapping("/image")
    @Operation(summary = "Remove the restaurant's picture (the app shows its first letter)")
    public RestaurantDto removeRestaurantImage(@PathVariable UUID restaurantId, @AuthenticationPrincipal Jwt jwt) {
        return dto(images.removeRestaurantImage(restaurantId, CurrentUser.from(jwt)));
    }

    @PutMapping("/items/{itemId}/image")
    @Operation(summary = "Use an uploaded picture for a dish")
    public MenuItemDto setItemImage(@PathVariable UUID restaurantId, @PathVariable UUID itemId,
                                    @Valid @RequestBody ImageRequest req, @AuthenticationPrincipal Jwt jwt) {
        return dto(images.setItemImage(restaurantId, itemId, req.key(), CurrentUser.from(jwt)));
    }

    @DeleteMapping("/items/{itemId}/image")
    @Operation(summary = "Remove a dish's picture")
    public MenuItemDto removeItemImage(@PathVariable UUID restaurantId, @PathVariable UUID itemId,
                                       @AuthenticationPrincipal Jwt jwt) {
        return dto(images.removeItemImage(restaurantId, itemId, CurrentUser.from(jwt)));
    }

    private RestaurantDto dto(Restaurant r) {
        return RestaurantDto.from(r, openStatus.of(r), imageUrls.url(r.getImageKey(), r.getImageUrl()));
    }

    private MenuItemDto dto(MenuItem i) {
        return MenuItemDto.from(i, imageUrls.url(i.getImageKey(), i.getImageUrl()));
    }
}

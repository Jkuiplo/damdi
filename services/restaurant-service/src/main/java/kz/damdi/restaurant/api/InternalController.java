package kz.damdi.restaurant.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import kz.damdi.restaurant.api.dto.DishRatingRequest;
import kz.damdi.restaurant.api.dto.ItemLookupRequest;
import kz.damdi.restaurant.api.dto.ItemLookupResponse;
import kz.damdi.restaurant.api.dto.TokenVersionRequest;
import kz.damdi.restaurant.config.TokenVersions;
import kz.damdi.restaurant.domain.Restaurant;
import kz.damdi.restaurant.service.MenuService;
import kz.damdi.restaurant.service.OpenStatus;
import kz.damdi.restaurant.service.RestaurantService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * Service-to-service endpoints. Not routed by the gateway; SecurityConfig also
 * requires the SERVICE role for /internal/**.
 */
@RestController
@RequestMapping("/internal")
@Tag(name = "Internal (service-to-service)")
public class InternalController {

    private final RestaurantService restaurantService;
    private final MenuService menuService;
    private final OpenStatus openStatus;
    private final TokenVersions tokenVersions;

    public InternalController(RestaurantService restaurantService, MenuService menuService, OpenStatus openStatus,
                              TokenVersions tokenVersions) {
        this.restaurantService = restaurantService;
        this.menuService = menuService;
        this.openStatus = openStatus;
        this.tokenVersions = tokenVersions;
    }

    @PostMapping("/menu-items/lookup")
    @Operation(summary = "Current names and prices for items being ordered (called by order-service)")
    public ItemLookupResponse lookup(@Valid @RequestBody ItemLookupRequest req) {
        Restaurant r = restaurantService.get(req.restaurantId());
        var items = menuService.findItems(r.getId(), req.itemIds()).stream()
            .map(i -> new ItemLookupResponse.Item(i.getId(), i.getName(), i.getPriceMinor(), i.isAvailable()))
            .toList();
        OpenStatus.Status status = openStatus.of(r);
        return new ItemLookupResponse(r.getId(), r.getName(), r.getAddress(), r.getLat(), r.getLng(),
            r.isActive(), r.getAvgPrepMinutes(), items, status.openNow(), status.opensAt());
    }

    @PutMapping("/menu-items/{itemId}/rating")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "order-service: a dish's rating totals after a new rating (older totals are ignored)")
    public void setRating(@PathVariable UUID itemId, @Valid @RequestBody DishRatingRequest req) {
        menuService.setRating(itemId, req.count(), req.average());
    }

    @PutMapping("/users/{userId}/token-version")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "order-service: this user's tokens below this version are revoked (block, new password, ...)")
    public void raiseTokenVersion(@PathVariable UUID userId, @Valid @RequestBody TokenVersionRequest req) {
        tokenVersions.raise(userId, req.version());
    }
}

package kz.damdi.restaurant.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import kz.damdi.restaurant.api.dto.ItemLookupRequest;
import kz.damdi.restaurant.api.dto.ItemLookupResponse;
import kz.damdi.restaurant.domain.Restaurant;
import kz.damdi.restaurant.service.MenuService;
import kz.damdi.restaurant.service.RestaurantService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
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

    public InternalController(RestaurantService restaurantService, MenuService menuService) {
        this.restaurantService = restaurantService;
        this.menuService = menuService;
    }

    @PostMapping("/menu-items/lookup")
    @Operation(summary = "Current names and prices for items being ordered (called by order-service)")
    public ItemLookupResponse lookup(@Valid @RequestBody ItemLookupRequest req) {
        Restaurant r = restaurantService.get(req.restaurantId());
        var items = menuService.findItems(r.getId(), req.itemIds()).stream()
            .map(i -> new ItemLookupResponse.Item(i.getId(), i.getName(), i.getPriceMinor(), i.isAvailable()))
            .toList();
        return new ItemLookupResponse(r.getId(), r.getName(), r.getAddress(), r.getLat(), r.getLng(),
            r.isActive(), r.getAvgPrepMinutes(), items);
    }
}

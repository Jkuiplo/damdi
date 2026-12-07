package kz.damdi.restaurant.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;
import kz.damdi.restaurant.api.dto.ActiveRequest;
import kz.damdi.restaurant.api.dto.CategoryDto;
import kz.damdi.restaurant.api.dto.MenuDto;
import kz.damdi.restaurant.api.dto.MenuItemDto;
import kz.damdi.restaurant.api.dto.RestaurantDto;
import kz.damdi.restaurant.api.dto.RestaurantRequest;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.domain.Restaurant;
import kz.damdi.restaurant.service.MenuService;
import kz.damdi.restaurant.service.RestaurantService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/restaurants")
@Tag(name = "Restaurants")
public class RestaurantController {

    private final RestaurantService restaurantService;
    private final MenuService menuService;

    public RestaurantController(RestaurantService restaurantService, MenuService menuService) {
        this.restaurantService = restaurantService;
        this.menuService = menuService;
    }

    @GetMapping
    @Operation(summary = "List or search restaurants (public). includeInactive is honoured for admins only.")
    public List<RestaurantDto> list(@RequestParam(required = false) String q,
                                    @RequestParam(required = false) String cuisine,
                                    @RequestParam(defaultValue = "false") boolean includeInactive,
                                    @AuthenticationPrincipal Jwt jwt) {
        boolean admin = jwt != null && CurrentUser.from(jwt).isAdmin();
        return restaurantService.search(q, cuisine, includeInactive && admin).stream()
            .map(RestaurantDto::from).toList();
    }

    @GetMapping("/{id}")
    @Operation(summary = "Get one restaurant (public)")
    public RestaurantDto get(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        return RestaurantDto.from(restaurantService.getVisible(id, userOrNull(jwt)));
    }

    @GetMapping("/{id}/menu")
    @Operation(summary = "Restaurant with its menu grouped by category (public)")
    public MenuDto menu(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        Restaurant restaurant = restaurantService.getVisible(id, userOrNull(jwt));
        MenuService.Menu menu = menuService.getMenu(id);
        Map<UUID, List<MenuItemDto>> itemsByCategory = menu.items().stream()
            .map(MenuItemDto::from)
            .collect(Collectors.groupingBy(MenuItemDto::categoryId));
        List<CategoryDto> categories = menu.categories().stream()
            .map(c -> CategoryDto.from(c, itemsByCategory.getOrDefault(c.getId(), List.of())))
            .sorted(Comparator.comparingInt(CategoryDto::position))
            .toList();
        return new MenuDto(RestaurantDto.from(restaurant), categories);
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Create a restaurant (admin)")
    public RestaurantDto create(@Valid @RequestBody RestaurantRequest req) {
        return RestaurantDto.from(restaurantService.create(req));
    }

    @PutMapping("/{id}")
    @PreAuthorize("hasAnyRole('ADMIN', 'RESTAURANT_OWNER')")
    @Operation(summary = "Update restaurant details (admin, or the restaurant's owner)")
    public RestaurantDto update(@PathVariable UUID id, @Valid @RequestBody RestaurantRequest req,
                                @AuthenticationPrincipal Jwt jwt) {
        return RestaurantDto.from(restaurantService.update(id, req, CurrentUser.from(jwt)));
    }

    @PatchMapping("/{id}/active")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Activate or deactivate a restaurant (admin)")
    public RestaurantDto setActive(@PathVariable UUID id, @Valid @RequestBody ActiveRequest req) {
        return RestaurantDto.from(restaurantService.setActive(id, req.active()));
    }

    private static CurrentUser userOrNull(Jwt jwt) {
        return jwt == null ? null : CurrentUser.from(jwt);
    }
}

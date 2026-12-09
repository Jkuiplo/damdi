package kz.damdi.order.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import kz.damdi.order.api.dto.DishRatingsDto;
import kz.damdi.order.api.dto.RateDishesRequest;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.service.RatingService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** The customer rates the dishes of a delivered order (1-5 stars each, final). */
@RestController
@RequestMapping("/api/orders")
@Tag(name = "Dish ratings")
@PreAuthorize("hasRole('CUSTOMER')")
public class RatingController {

    private final RatingService ratings;

    public RatingController(RatingService ratings) {
        this.ratings = ratings;
    }

    @GetMapping("/{id}/ratings")
    @Operation(summary = "The order's dishes with the customer's stars (null = not rated) and whether rating is open")
    public DishRatingsDto get(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        return ratings.get(id, CurrentUser.from(jwt));
    }

    @PostMapping("/{id}/ratings")
    @Operation(summary = "Rate dishes of a delivered order (within 14 days, once per dish)")
    public DishRatingsDto rate(@PathVariable UUID id, @Valid @RequestBody RateDishesRequest req,
                               @AuthenticationPrincipal Jwt jwt) {
        return ratings.rate(id, req, CurrentUser.from(jwt));
    }

    @GetMapping("/my/to-rate")
    @Operation(summary = "Recently delivered orders with dishes still to rate, newest first")
    public List<DishRatingsDto> toRate(@AuthenticationPrincipal Jwt jwt) {
        return ratings.toRate(CurrentUser.from(jwt));
    }
}

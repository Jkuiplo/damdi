package kz.damdi.order.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import kz.damdi.order.api.dto.CreateOrderRequest;
import kz.damdi.order.api.dto.KitchenTodayDto;
import kz.damdi.order.api.dto.OrderDto;
import kz.damdi.order.api.dto.QuoteDto;
import kz.damdi.order.api.dto.QuoteRequest;
import kz.damdi.order.api.dto.TransitionRequest;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.service.KitchenStatsService;
import kz.damdi.order.service.OrderService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/orders")
@Tag(name = "Orders")
public class OrderController {

    private final OrderService orderService;
    private final KitchenStatsService kitchenStats;

    public OrderController(OrderService orderService, KitchenStatsService kitchenStats) {
        this.orderService = orderService;
        this.kitchenStats = kitchenStats;
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    @PreAuthorize("hasRole('CUSTOMER')")
    @Operation(summary = "Place an order (prices are taken from restaurant-service, not from the request)",
        description = "Optional: address {street, building, apartment, entrance, floor, intercom} (then dropoffAddress "
            + "is built from it), contactPhone (default: profile phone), paymentMethod CASH|CARD (default CASH, card is a "
            + "demo), expectedTotalMinor (409 if the server's total differs).")
    public OrderDto create(@Valid @RequestBody CreateOrderRequest req, @AuthenticationPrincipal Jwt jwt,
                           @RequestHeader(value = "Idempotency-Key", required = false) UUID checkoutId) {
        return orderService.create(CurrentUser.from(jwt), req, checkoutId);
    }

    @PostMapping("/quote")
    @PreAuthorize("hasRole('CUSTOMER')")
    @Operation(summary = "Price a cart before ordering: items total, delivery fee and total, as an order would get")
    public QuoteDto quote(@Valid @RequestBody QuoteRequest req) {
        return orderService.quote(req);
    }

    @GetMapping("/my")
    @PreAuthorize("hasRole('CUSTOMER')")
    @Operation(summary = "The customer's orders, newest first")
    public List<OrderDto> my(@AuthenticationPrincipal Jwt jwt) {
        return orderService.myOrders(CurrentUser.from(jwt));
    }

    @GetMapping("/{id}")
    @Operation(summary = "One order (customer: own; staff/owner: own restaurant; courier: assigned or claimable; admin: any)")
    public OrderDto get(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        return orderService.get(id, CurrentUser.from(jwt));
    }

    @PostMapping("/{id}/transitions")
    @PreAuthorize("hasAnyRole('CUSTOMER', 'RESTAURANT_STAFF', 'COURIER', 'ADMIN')")
    @Operation(summary = "Change status following the order life cycle; see OrderTransitions for who may do what")
    public OrderDto transition(@PathVariable UUID id, @Valid @RequestBody TransitionRequest req,
                               @AuthenticationPrincipal Jwt jwt) {
        return orderService.transition(id, req.to(), req.reason(), CurrentUser.from(jwt));
    }

    @GetMapping("/restaurant/{restaurantId}")
    @PreAuthorize("hasAnyRole('RESTAURANT_STAFF', 'RESTAURANT_OWNER', 'ADMIN')")
    @Operation(summary = "Restaurant order queue (active=true) or recent history (active=false)")
    public List<OrderDto> restaurantOrders(@PathVariable UUID restaurantId,
                                           @RequestParam(defaultValue = "true") boolean active,
                                           @AuthenticationPrincipal Jwt jwt) {
        return orderService.restaurantOrders(restaurantId, active, CurrentUser.from(jwt));
    }

    @GetMapping("/restaurant/{restaurantId}/today")
    @PreAuthorize("hasAnyRole('RESTAURANT_STAFF', 'RESTAURANT_OWNER', 'ADMIN')")
    @Operation(summary = "The kitchen's day: orders today, queue, average Accept -> Ready minutes (today, 7 days), "
        + "on-time share, late now, orders per hour. No money fields")
    public KitchenTodayDto today(@PathVariable UUID restaurantId, @AuthenticationPrincipal Jwt jwt) {
        return kitchenStats.today(restaurantId, CurrentUser.from(jwt));
    }

    @GetMapping("/available")
    @PreAuthorize("hasRole('COURIER')")
    @Operation(summary = "Orders without a courier that can be claimed")
    public List<OrderDto> available() {
        return orderService.availableForCouriers();
    }

    @GetMapping("/courier")
    @PreAuthorize("hasRole('COURIER')")
    @Operation(summary = "The courier's orders: active ones (active=true) or recent history")
    public List<OrderDto> courierOrders(@RequestParam(defaultValue = "true") boolean active,
                                        @AuthenticationPrincipal Jwt jwt) {
        return orderService.courierOrders(CurrentUser.from(jwt), active);
    }
}

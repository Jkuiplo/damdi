package kz.damdi.order.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kz.damdi.order.api.dto.CreateUserRequest;
import kz.damdi.order.api.dto.ForceStatusRequest;
import kz.damdi.order.api.dto.OrderDto;
import kz.damdi.order.api.dto.PageDto;
import kz.damdi.order.api.dto.ResetPasswordResponse;
import kz.damdi.order.api.dto.UpdateUserRequest;
import kz.damdi.order.api.dto.UserDto;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.domain.OrderStatus;
import kz.damdi.order.service.AnalyticsService;
import kz.damdi.order.service.OrderService;
import kz.damdi.order.service.UserAdminService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Admin-only endpoints (also enforced for the whole /api/admin/** path in SecurityConfig). */
@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
@Tag(name = "Admin")
public class AdminController {

    private final OrderService orderService;
    private final UserAdminService userAdminService;
    private final AnalyticsService analyticsService;

    public AdminController(OrderService orderService, UserAdminService userAdminService,
                           AnalyticsService analyticsService) {
        this.orderService = orderService;
        this.userAdminService = userAdminService;
        this.analyticsService = analyticsService;
    }

    @GetMapping("/orders")
    @Operation(summary = "All orders, filterable by status and restaurant, newest first")
    public PageDto<OrderDto> orders(@RequestParam(required = false) OrderStatus status,
                                    @RequestParam(required = false) UUID restaurantId,
                                    @RequestParam(defaultValue = "0") int page,
                                    @RequestParam(defaultValue = "20") int size) {
        return orderService.adminSearch(status, restaurantId, Math.max(page, 0), Math.max(size, 1));
    }

    @GetMapping("/orders/active-counts")
    @Operation(summary = "Number of open orders per status (live board)")
    public Map<String, Long> activeCounts() {
        return analyticsService.activeByStatus();
    }

    @PostMapping("/orders/{id}/force-status")
    @Operation(summary = "Override: set any status (reason required, recorded as forced in history)")
    public OrderDto forceStatus(@PathVariable UUID id, @Valid @RequestBody ForceStatusRequest req,
                                @AuthenticationPrincipal Jwt jwt) {
        return orderService.force(id, req.status(), req.reason(), CurrentUser.from(jwt));
    }

    @GetMapping("/users")
    @Operation(summary = "All users, optionally filtered by role")
    public List<UserDto> users(@RequestParam(required = false) String role) {
        return userAdminService.list(role);
    }

    @PostMapping("/users")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a user of any role (couriers also get a courier-service profile)")
    public UserDto createUser(@Valid @RequestBody CreateUserRequest req, @AuthenticationPrincipal Jwt jwt) {
        return userAdminService.create(req, CurrentUser.from(jwt));
    }

    @PatchMapping("/users/{id}")
    @Operation(summary = "Update name/phone/restaurant, or block (enabled=false) / unblock a user. "
        + "Blocking ends the user's sessions at once.")
    public UserDto updateUser(@PathVariable UUID id, @Valid @RequestBody UpdateUserRequest req,
                              @AuthenticationPrincipal Jwt jwt) {
        return userAdminService.update(id, req, CurrentUser.from(jwt));
    }

    @PostMapping("/users/{id}/reset-password")
    @Operation(summary = "Set a random temporary password, returned once. The user must choose a new "
        + "password at the next login; their current sessions end and a login lock is lifted.")
    public ResetPasswordResponse resetPassword(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        return userAdminService.resetPassword(id, CurrentUser.from(jwt));
    }
}

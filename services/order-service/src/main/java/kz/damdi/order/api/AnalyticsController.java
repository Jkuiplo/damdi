package kz.damdi.order.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.time.LocalDate;
import java.util.UUID;
import kz.damdi.order.api.dto.AnalyticsDto;
import kz.damdi.order.api.dto.CourierAnalyticsDto;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.service.AnalyticsService;
import org.springframework.format.annotation.DateTimeFormat;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/analytics")
@Tag(name = "Analytics")
public class AnalyticsController {

    private final AnalyticsService analytics;

    public AnalyticsController(AnalyticsService analytics) {
        this.analytics = analytics;
    }

    @GetMapping("/restaurants/{restaurantId}")
    @PreAuthorize("hasAnyRole('RESTAURANT_OWNER', 'ADMIN')")
    @Operation(summary = "Owner dashboard (own restaurant only). Dates are yyyy-MM-dd, default last 30 days.")
    public AnalyticsDto restaurant(@PathVariable UUID restaurantId,
                                   @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                   @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to,
                                   @AuthenticationPrincipal Jwt jwt) {
        CurrentUser user = CurrentUser.from(jwt);
        if (!user.is(Roles.ADMIN) && !restaurantId.equals(user.restaurantId())) {
            throw ApiException.forbidden("You can only see your own restaurant's analytics");
        }
        return analytics.compute(restaurantId, from, to);
    }

    @GetMapping("/courier")
    @PreAuthorize("hasRole('COURIER')")
    @Operation(summary = "My delivered orders and estimated earnings from delivery fees, including today")
    public CourierAnalyticsDto courier(@AuthenticationPrincipal Jwt jwt,
                                       @RequestParam(defaultValue = "7") int days) {
        return analytics.courier(CurrentUser.from(jwt).courierId(), days);
    }

    @GetMapping("/platform")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Platform-wide numbers with a per-restaurant breakdown (admin)")
    public AnalyticsDto platform(@RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate from,
                                 @RequestParam(required = false) @DateTimeFormat(iso = DateTimeFormat.ISO.DATE) LocalDate to) {
        return analytics.compute(null, from, to);
    }
}

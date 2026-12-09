package kz.damdi.order.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import kz.damdi.order.api.dto.AssignCourierRequest;
import kz.damdi.order.api.dto.OrderDto;
import kz.damdi.order.api.dto.ReassignCourierRequest;
import kz.damdi.order.api.dto.TransitionRequest;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.service.OrderService;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Service-to-service endpoints (SERVICE role only, not routed by the gateway). */
@RestController
@RequestMapping("/internal/orders")
@Tag(name = "Internal (service-to-service)")
public class InternalController {

    private final OrderService orderService;

    public InternalController(OrderService orderService) {
        this.orderService = orderService;
    }

    @PostMapping("/{id}/assign-courier")
    @Operation(summary = "courier-service: a courier claimed this order")
    public OrderDto assignCourier(@PathVariable UUID id, @Valid @RequestBody AssignCourierRequest req) {
        return orderService.assignCourier(id, req.courierId());
    }

    @PostMapping("/{id}/unassign-courier")
    @Operation(summary = "courier-service: the courier gives the order back before pickup (only the same courier)")
    public OrderDto unassignCourier(@PathVariable UUID id, @Valid @RequestBody AssignCourierRequest req) {
        return orderService.unassignCourier(id, req.courierId());
    }

    @PostMapping("/{id}/reassign-courier")
    @Operation(summary = "courier-service: an admin hands the order to another courier (audited here)")
    public OrderDto reassignCourier(@PathVariable UUID id, @Valid @RequestBody ReassignCourierRequest req) {
        return orderService.reassignCourier(id, req.courierId(), req.adminUserId(), req.reason());
    }

    @PostMapping("/{id}/status")
    @Operation(summary = "courier-service: delivery photo verified -> DELIVERED")
    public OrderDto status(@PathVariable UUID id, @Valid @RequestBody TransitionRequest req,
                           @AuthenticationPrincipal Jwt jwt) {
        return orderService.transition(id, req.to(), req.reason(), CurrentUser.from(jwt));
    }

    @GetMapping("/{id}")
    @Operation(summary = "courier-service: read an order (e.g. check it is PICKED_UP before a photo upload)")
    public OrderDto get(@PathVariable UUID id, @AuthenticationPrincipal Jwt jwt) {
        return orderService.get(id, CurrentUser.from(jwt));
    }
}

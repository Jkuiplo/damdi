package kz.damdi.courier.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import kz.damdi.courier.api.dto.AssignmentDto;
import kz.damdi.courier.api.dto.DispatchAlertDto;
import kz.damdi.courier.api.dto.DispatchDetailsDto;
import kz.damdi.courier.api.dto.ReassignRequest;
import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.service.DispatchService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/admin/deliveries")
@Tag(name = "Admin: deliveries")
@PreAuthorize("hasRole('ADMIN')")
public class DispatchAdminController {

    private final DispatchService dispatch;

    public DispatchAdminController(DispatchService dispatch) {
        this.dispatch = dispatch;
    }

    @GetMapping("/alerts")
    @Operation(summary = "Orders nobody accepted (every nearby courier declined or let the offer run out)")
    public List<DispatchAlertDto> alerts() {
        return dispatch.alerts();
    }

    @GetMapping("/{orderId}")
    @Operation(summary = "Offers made for the order and every courier it had")
    public DispatchDetailsDto details(@PathVariable UUID orderId) {
        return dispatch.details(orderId);
    }

    @PostMapping("/{orderId}/assign")
    @Operation(summary = "Give an active order (also on the way) to this courier; audited in order-service")
    public AssignmentDto assign(@PathVariable UUID orderId, @Valid @RequestBody ReassignRequest req,
                                @AuthenticationPrincipal Jwt jwt) {
        return dispatch.reassign(orderId, req.courierId(), req.reason(), CurrentUser.from(jwt));
    }
}

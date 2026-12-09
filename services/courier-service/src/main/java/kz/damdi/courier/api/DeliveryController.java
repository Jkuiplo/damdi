package kz.damdi.courier.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import kz.damdi.courier.api.dto.AssignmentDto;
import kz.damdi.courier.api.dto.GiveBackRequest;
import kz.damdi.courier.api.dto.PhotoDto;
import kz.damdi.courier.api.dto.TrackingDto;
import kz.damdi.courier.api.dto.UploadUrlRequest;
import kz.damdi.courier.api.dto.UploadUrlResponse;
import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.service.DeliveryService;
import kz.damdi.courier.service.DispatchService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/deliveries/{orderId}")
@Tag(name = "Deliveries")
public class DeliveryController {

    private final DeliveryService deliveryService;
    private final DispatchService dispatchService;

    public DeliveryController(DeliveryService deliveryService, DispatchService dispatchService) {
        this.deliveryService = deliveryService;
        this.dispatchService = dispatchService;
    }

    @PostMapping("/claim")
    @PreAuthorize("hasRole('COURIER')")
    @Operation(summary = "Take an available order")
    public AssignmentDto claim(@PathVariable UUID orderId, @AuthenticationPrincipal Jwt jwt) {
        return dispatchService.claim(orderId, CurrentUser.from(jwt));
    }

    @PostMapping("/give-back")
    @PreAuthorize("hasRole('COURIER')")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Can't deliver after all (only before pickup): the order goes to the next courier")
    public void giveBack(@PathVariable UUID orderId, @Valid @RequestBody(required = false) GiveBackRequest req,
                         @AuthenticationPrincipal Jwt jwt) {
        dispatchService.giveBack(orderId, req == null ? null : req.reason(), CurrentUser.from(jwt));
    }

    @GetMapping("/tracking")
    @Operation(summary = "Live courier position + pickup/drop-off (customer of the order, its courier, restaurant, admin)")
    public TrackingDto tracking(@PathVariable UUID orderId, @AuthenticationPrincipal Jwt jwt) {
        return deliveryService.tracking(orderId, CurrentUser.from(jwt));
    }

    @PostMapping("/photos/upload-url")
    @PreAuthorize("hasRole('COURIER')")
    @Operation(summary = "Presigned URL to upload the delivery photo (order must be PICKED_UP)")
    public UploadUrlResponse uploadUrl(@PathVariable UUID orderId, @Valid @RequestBody UploadUrlRequest req,
                                       @AuthenticationPrincipal Jwt jwt) {
        return deliveryService.requestUploadUrl(orderId, req.contentType(), CurrentUser.from(jwt));
    }

    @GetMapping("/photos")
    @Operation(summary = "Delivery photos with verification status and short-lived download links")
    public List<PhotoDto> photos(@PathVariable UUID orderId, @AuthenticationPrincipal Jwt jwt) {
        return deliveryService.photos(orderId, CurrentUser.from(jwt));
    }
}

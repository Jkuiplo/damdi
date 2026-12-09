package kz.damdi.courier.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.UUID;
import kz.damdi.courier.api.dto.CourierDto;
import kz.damdi.courier.api.dto.CreateCourierRequest;
import kz.damdi.courier.api.dto.OrderUpdate;
import kz.damdi.courier.api.dto.PhotoDto;
import kz.damdi.courier.api.dto.SyncCourierRequest;
import kz.damdi.courier.api.dto.VerificationResult;
import kz.damdi.courier.service.CourierService;
import kz.damdi.courier.service.DeliveryService;
import kz.damdi.courier.service.DispatchService;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Service-to-service endpoints (SERVICE role only, not routed by the gateway). */
@RestController
@RequestMapping("/internal")
@Tag(name = "Internal (service-to-service)")
public class InternalController {

    private final CourierService courierService;
    private final DeliveryService deliveryService;
    private final DispatchService dispatchService;

    public InternalController(CourierService courierService, DeliveryService deliveryService,
                              DispatchService dispatchService) {
        this.courierService = courierService;
        this.deliveryService = deliveryService;
        this.dispatchService = dispatchService;
    }

    @PutMapping("/dispatches/{orderId}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "order-service: status changed (cooking, ready, cancelled...): start or stop offering it")
    public void orderUpdated(@PathVariable UUID orderId, @Valid @RequestBody OrderUpdate update) {
        if (!orderId.equals(update.orderId())) {
            throw ApiException.badRequest("orderId in the path and body differ");
        }
        dispatchService.orderUpdated(update);
    }

    @PostMapping("/couriers")
    @Operation(summary = "order-service: create the courier profile for a new courier login (idempotent)")
    public CourierDto createCourier(@Valid @RequestBody CreateCourierRequest req) {
        return courierService.createProfile(req);
    }

    @PatchMapping("/couriers/by-user/{userId}")
    @Operation(summary = "order-service: copy name/phone, or deactivate when the user is blocked")
    public CourierDto syncCourier(@PathVariable UUID userId, @Valid @RequestBody SyncCourierRequest req) {
        return courierService.syncFromUser(userId, req);
    }

    @PostMapping("/photos/result")
    @Operation(summary = "photo-verifier: result of the AI check for an uploaded photo")
    public PhotoDto photoResult(@Valid @RequestBody VerificationResult result) {
        return deliveryService.applyVerification(result);
    }
}

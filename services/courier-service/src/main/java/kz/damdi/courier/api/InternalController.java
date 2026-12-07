package kz.damdi.courier.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import kz.damdi.courier.api.dto.CourierDto;
import kz.damdi.courier.api.dto.CreateCourierRequest;
import kz.damdi.courier.api.dto.PhotoDto;
import kz.damdi.courier.api.dto.VerificationResult;
import kz.damdi.courier.service.CourierService;
import kz.damdi.courier.service.DeliveryService;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

/** Service-to-service endpoints (SERVICE role only, not routed by the gateway). */
@RestController
@RequestMapping("/internal")
@Tag(name = "Internal (service-to-service)")
public class InternalController {

    private final CourierService courierService;
    private final DeliveryService deliveryService;

    public InternalController(CourierService courierService, DeliveryService deliveryService) {
        this.courierService = courierService;
        this.deliveryService = deliveryService;
    }

    @PostMapping("/couriers")
    @Operation(summary = "order-service: create the courier profile for a new courier login (idempotent)")
    public CourierDto createCourier(@Valid @RequestBody CreateCourierRequest req) {
        return courierService.createProfile(req);
    }

    @PostMapping("/photos/result")
    @Operation(summary = "photo-verifier: result of the AI check for an uploaded photo")
    public PhotoDto photoResult(@Valid @RequestBody VerificationResult result) {
        return deliveryService.applyVerification(result);
    }
}

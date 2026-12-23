package kz.damdi.courier.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import java.util.List;
import java.util.UUID;
import kz.damdi.courier.api.dto.ActiveRequest;
import kz.damdi.courier.api.dto.AvailabilityRequest;
import kz.damdi.courier.api.dto.CourierDto;
import kz.damdi.courier.api.dto.LocationUpdate;
import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.service.CourierService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/couriers")
@Tag(name = "Couriers")
public class CourierController {

    private final CourierService courierService;

    public CourierController(CourierService courierService) {
        this.courierService = courierService;
    }

    @GetMapping("/me")
    @PreAuthorize("hasRole('COURIER')")
    @Operation(summary = "The courier's own profile, availability and last position")
    public CourierDto me(@AuthenticationPrincipal Jwt jwt) {
        return courierService.me(CurrentUser.from(jwt));
    }

    @PatchMapping("/me/availability")
    @PreAuthorize("hasRole('COURIER')")
    @Operation(summary = "Go online / offline")
    public CourierDto availability(@Valid @RequestBody AvailabilityRequest req, @AuthenticationPrincipal Jwt jwt) {
        return courierService.setAvailability(CurrentUser.from(jwt), req.available());
    }

    public record VehicleRequest(@jakarta.validation.constraints.NotNull Vehicle vehicle) {
        public enum Vehicle { BICYCLE, SCOOTER, CAR, FOOT }
    }

    @PatchMapping("/me/vehicle")
    @PreAuthorize("hasRole('COURIER')")
    @Operation(summary = "Change the current courier's vehicle")
    public CourierDto vehicle(@Valid @RequestBody VehicleRequest req, @AuthenticationPrincipal Jwt jwt) {
        return courierService.setVehicle(CurrentUser.from(jwt), req.vehicle().name());
    }

    @PutMapping("/me/location")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @PreAuthorize("hasRole('COURIER')")
    @Operation(summary = "Report the current position (the app calls this every 3-5 seconds)")
    public void location(@Valid @RequestBody LocationUpdate req, @AuthenticationPrincipal Jwt jwt) {
        courierService.updateLocation(CurrentUser.from(jwt), req);
    }

    @GetMapping
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "All couriers with their last position (admin)")
    public List<CourierDto> list() {
        return courierService.list();
    }

    @PatchMapping("/{id}/active")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Activate / deactivate a courier (admin)")
    public CourierDto setActive(@PathVariable UUID id, @Valid @RequestBody ActiveRequest req) {
        return courierService.setActive(id, req.active());
    }
}

package kz.damdi.order.partner;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.validation.Valid;
import java.util.Map;
import java.util.UUID;
import kz.damdi.order.config.CurrentUser;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@Tag(name = "Partner requests")
public class PartnerRequestController {

    private final PartnerRequestService service;

    public PartnerRequestController(PartnerRequestService service) {
        this.service = service;
    }

    @PostMapping("/api/partner-requests")
    @ResponseStatus(HttpStatus.ACCEPTED)
    @Operation(summary = "Public, no login: \"add my restaurant\". 202 when received; 400 invalid; 429 more than "
        + "5 an hour from one IP")
    public Map<String, Boolean> submit(@Valid @RequestBody PartnerRequestForm form, HttpServletRequest http) {
        service.submit(form, clientIp(http));
        return Map.of("received", true);
    }

    @GetMapping("/api/admin/partner-requests")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Requests, newest first, optionally of one status; with counts per status")
    public PartnerRequestPage list(@RequestParam(required = false) PartnerRequestStatus status,
                                   @RequestParam(defaultValue = "0") int page,
                                   @RequestParam(defaultValue = "20") int size) {
        return service.list(status, page, size);
    }

    @GetMapping("/api/admin/partner-requests/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    public PartnerRequestDto get(@PathVariable UUID id) {
        return service.get(id);
    }

    @PatchMapping("/api/admin/partner-requests/{id}")
    @PreAuthorize("hasRole('ADMIN')")
    @Operation(summary = "Change status and/or note. CREATED needs restaurantId and is final (409 afterwards)")
    public PartnerRequestDto update(@PathVariable UUID id, @Valid @RequestBody PartnerRequestUpdate update,
                                    @AuthenticationPrincipal Jwt jwt) {
        return service.update(id, update, CurrentUser.from(jwt));
    }

    /**
     * The sender's address as the gateway saw it: the LAST X-Forwarded-For entry is the one our
     * gateway added (earlier entries come from the client and can be made up).
     */
    static String clientIp(HttpServletRequest http) {
        String forwarded = http.getHeader("X-Forwarded-For");
        if (forwarded != null && !forwarded.isBlank()) {
            String[] parts = forwarded.split(",");
            return parts[parts.length - 1].strip();
        }
        return http.getRemoteAddr();
    }
}

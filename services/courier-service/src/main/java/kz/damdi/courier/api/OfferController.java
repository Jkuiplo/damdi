package kz.damdi.courier.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import java.util.List;
import java.util.UUID;
import kz.damdi.courier.api.dto.AssignmentDto;
import kz.damdi.courier.api.dto.OfferDto;
import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.service.DispatchService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/** Offers: "do you take this order?" with a time limit. Poll GET while online. */
@RestController
@RequestMapping("/api/deliveries/offers")
@Tag(name = "Offers")
@PreAuthorize("hasRole('COURIER')")
public class OfferController {

    private final DispatchService dispatch;

    public OfferController(DispatchService dispatch) {
        this.dispatch = dispatch;
    }

    @GetMapping
    @Operation(summary = "My open offer (empty list or one), with secondsLeft")
    public List<OfferDto> mine(@AuthenticationPrincipal Jwt jwt, @RequestParam(defaultValue = "false") boolean background) {
        return dispatch.myOffers(CurrentUser.from(jwt), background);
    }

    @PostMapping("/{offerId}/accept")
    @Operation(summary = "Take the offered order; 409 if the offer ran out or someone else got the order")
    public AssignmentDto accept(@PathVariable UUID offerId, @AuthenticationPrincipal Jwt jwt) {
        return dispatch.accept(offerId, CurrentUser.from(jwt));
    }

    @PostMapping("/{offerId}/decline")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    @Operation(summary = "Say no; the order is offered to the next courier at once")
    public void decline(@PathVariable UUID offerId, @AuthenticationPrincipal Jwt jwt) {
        dispatch.decline(offerId, CurrentUser.from(jwt));
    }
}

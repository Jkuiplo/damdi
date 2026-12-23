package kz.damdi.order.api;

import jakarta.validation.Valid;
import java.util.List;
import kz.damdi.order.api.dto.CreateStaffRequest;
import kz.damdi.order.api.dto.ResetPasswordResponse;
import kz.damdi.order.api.dto.UserDto;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.service.UserAdminService;
import org.springframework.http.HttpStatus;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth/staff")
@PreAuthorize("hasRole('RESTAURANT_OWNER')")
public class StaffController {
    private final UserAdminService users;

    public StaffController(UserAdminService users) {
        this.users = users;
    }

    @GetMapping
    public List<UserDto> staff(@AuthenticationPrincipal Jwt jwt) {
        return users.staff(CurrentUser.from(jwt));
    }

    @PostMapping
    @ResponseStatus(HttpStatus.CREATED)
    public ResetPasswordResponse create(@Valid @RequestBody CreateStaffRequest request, @AuthenticationPrincipal Jwt jwt) {
        return users.createStaff(request, CurrentUser.from(jwt));
    }
}

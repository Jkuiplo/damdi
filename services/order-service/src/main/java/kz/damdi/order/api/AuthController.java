package kz.damdi.order.api;

import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import kz.damdi.order.api.dto.AuthResponse;
import kz.damdi.order.api.dto.ChangePasswordRequest;
import kz.damdi.order.api.dto.LoginRequest;
import kz.damdi.order.api.dto.RegisterRequest;
import kz.damdi.order.api.dto.UpdateProfileRequest;
import kz.damdi.order.api.dto.UserDto;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.service.AuthService;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PatchMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/auth")
@Tag(name = "Auth")
public class AuthController {

    private final AuthService authService;

    public AuthController(AuthService authService) {
        this.authService = authService;
    }

    @PostMapping("/login")
    @Operation(summary = "Email + password -> JWT (send it as 'Authorization: Bearer <token>')")
    public AuthResponse login(@Valid @RequestBody LoginRequest req) {
        return authService.login(req);
    }

    @PostMapping("/register")
    @ResponseStatus(HttpStatus.CREATED)
    @Operation(summary = "Create a customer account and log in")
    public AuthResponse register(@Valid @RequestBody RegisterRequest req) {
        return authService.register(req);
    }

    @GetMapping("/me")
    @Operation(summary = "The logged-in user's profile")
    public UserDto me(@AuthenticationPrincipal Jwt jwt) {
        return authService.me(CurrentUser.from(jwt).userId());
    }

    @PatchMapping("/me")
    @Operation(summary = "Edit your own name and phone (null = unchanged, empty phone = remove)")
    public UserDto updateMe(@Valid @RequestBody UpdateProfileRequest req, @AuthenticationPrincipal Jwt jwt) {
        return authService.updateProfile(CurrentUser.from(jwt), req);
    }

    @PostMapping("/password")
    @Operation(summary = "Change your password. Returns a new token: your other sessions end. "
        + "currentPassword is not needed right after an admin reset (user.mustChangePassword).")
    public AuthResponse changePassword(@Valid @RequestBody ChangePasswordRequest req, @AuthenticationPrincipal Jwt jwt) {
        return authService.changePassword(CurrentUser.from(jwt), req);
    }
}

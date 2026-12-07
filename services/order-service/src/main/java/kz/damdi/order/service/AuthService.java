package kz.damdi.order.service;

import java.time.Clock;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.dto.AuthResponse;
import kz.damdi.order.api.dto.LoginRequest;
import kz.damdi.order.api.dto.RegisterRequest;
import kz.damdi.order.api.dto.UserDto;
import kz.damdi.order.config.TokenService;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.domain.User;
import kz.damdi.order.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class AuthService {

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokens;
    private final Clock clock;
    // Compared against when the email is unknown, so a wrong email takes as long as a wrong password.
    private final String dummyHash;

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, TokenService tokens, Clock clock) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokens = tokens;
        this.clock = clock;
        this.dummyHash = passwordEncoder.encode("dummy-password-for-timing");
    }

    @Transactional(readOnly = true)
    public AuthResponse login(LoginRequest req) {
        User user = users.findByEmail(User.normalizeEmail(req.email())).orElse(null);
        boolean ok = passwordEncoder.matches(req.password(), user != null ? user.getPasswordHash() : dummyHash);
        if (user == null || !ok || !user.isEnabled()) {
            // Same message for every case; log the user id only (never the email).
            log.info("Login failed userId={}", user != null ? user.getId() : "unknown");
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }
        return issue(user);
    }

    @Transactional
    public AuthResponse register(RegisterRequest req) {
        String email = User.normalizeEmail(req.email());
        if (users.existsByEmail(email)) {
            throw ApiException.conflict("This email is already registered");
        }
        User user = new User(email, passwordEncoder.encode(req.password()), req.fullName().trim(), Roles.CUSTOMER,
            clock.instant());
        user.setPhone(req.phone());
        users.save(user);
        log.info("Customer registered userId={}", user.getId());
        return issue(user);
    }

    @Transactional(readOnly = true)
    public UserDto me(java.util.UUID userId) {
        return users.findById(userId).map(UserDto::from).orElseThrow(() -> ApiException.notFound("User"));
    }

    private AuthResponse issue(User user) {
        TokenService.IssuedToken t = tokens.forUser(user);
        return new AuthResponse(t.token(), t.expiresAt(), UserDto.from(user));
    }
}

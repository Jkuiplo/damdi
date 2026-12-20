package kz.damdi.order.service;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.ServiceUnavailableException;
import kz.damdi.order.api.dto.AuthResponse;
import kz.damdi.order.api.dto.ChangePasswordRequest;
import kz.damdi.order.api.dto.LoginRequest;
import kz.damdi.order.api.dto.RegisterRequest;
import kz.damdi.order.api.dto.UpdateProfileRequest;
import kz.damdi.order.api.dto.UserDto;
import kz.damdi.order.audit.AuditAction;
import kz.damdi.order.audit.AuditService;
import kz.damdi.order.client.CourierClient;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.config.DamdiProperties;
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

/** Login, registration and the user's own account (profile, password). */
@Service
public class AuthService {
    @org.springframework.beans.factory.annotation.Value("${SUPPORTED_LANGUAGES:ru,kk,en}")
    private List<String> supportedLanguages;

    private static final Logger log = LoggerFactory.getLogger(AuthService.class);

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final TokenService tokens;
    private final AuditService audit;
    private final CourierClient courierClient;
    private final TokenRevocations revocations;
    private final DamdiProperties.Accounts limits;
    private final Clock clock;
    // Compared against when the email is unknown, so a wrong email takes as long as a wrong password.
    private final String dummyHash;

    public AuthService(UserRepository users, PasswordEncoder passwordEncoder, TokenService tokens, AuditService audit,
                       CourierClient courierClient, TokenRevocations revocations, DamdiProperties props, Clock clock) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.tokens = tokens;
        this.audit = audit;
        this.courierClient = courierClient;
        this.revocations = revocations;
        this.limits = props.accounts();
        this.clock = clock;
        this.dummyHash = passwordEncoder.encode("dummy-password-for-timing");
    }

    /**
     * Order of checks: locked (429) -> wrong password (401, counted) -> blocked (403) -> ok.
     * The password is always checked, so every answer takes about as long.
     * noRollbackFor: a counted wrong password must be saved although we answer with an error.
     */
    @Transactional(noRollbackFor = ApiException.class)
    public AuthResponse login(LoginRequest req) {
        Instant now = clock.instant();
        User user = users.findByEmail(User.normalizeEmail(req.email())).orElse(null);
        boolean ok = passwordEncoder.matches(req.password(), user != null ? user.getPasswordHash() : dummyHash);
        if (user != null && user.isLocked(now)) {
            throw locked(user.getLockedUntil(), now);
        }
        if (user == null || !ok) {
            // Same message for every case; log the user id only (never the email).
            log.info("Login failed userId={}", user != null ? user.getId() : "unknown");
            if (user != null) {
                countWrongPassword(user, now);
            }
            throw new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password");
        }
        if (!user.isEnabled()) {
            // Only someone who knows the password learns that the account is blocked.
            throw ApiException.forbidden("This account is blocked. Please contact support.");
        }
        if (user.getLockedUntil() != null || user.getFailedLogins() > 0) {
            users.clearFailedLogins(user.getId());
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
    public UserDto me(UUID userId) {
        return UserDto.from(find(userId));
    }

    /** Own name and phone. A courier's copy in courier-service (shown while tracking) is updated too. */
    @Transactional
    public UserDto updateProfile(CurrentUser me, UpdateProfileRequest req) {
        User user = find(me.userId());
        List<String> changed = new ArrayList<>();
        if (req.fullName() != null && !req.fullName().trim().equals(user.getFullName())) {
            user.setFullName(req.fullName().trim());
            changed.add("fullName");
        }
        String phone = req.phone() == null ? null : (req.phone().isBlank() ? "" : req.phone().trim());
        if (phone != null && !phone.equals(user.getPhone() == null ? "" : user.getPhone())) {
            user.setPhone(phone.isEmpty() ? null : phone);
            changed.add("phone");
        }
        if (req.language() != null && !req.language().equals(user.getLanguage())) {
            if (!supportedLanguages.contains(req.language())) throw ApiException.badRequest("Unsupported language");
            user.setLanguage(req.language());
            changed.add("language");
        }
        if (!changed.isEmpty()) {
            user.touch(clock.instant());
            if (user.getCourierId() != null && (changed.contains("phone") || changed.contains("fullName"))) {
                courierClient.sync(user.getId(), user.getFullName(), user.getPhone() == null ? "" : user.getPhone(), null);
            }
            audit.record(me, AuditAction.PROFILE_UPDATED, AuditService.USER, user.getId(), Map.of("fields", changed));
            log.info("Profile updated userId={} fields={}", user.getId(), changed);
        }
        return UserDto.from(user);
    }

    /**
     * Sets a new password and returns a fresh token: the token version goes up, so every other
     * session of this user (e.g. a stolen token) stops working in order-service.
     * A wrong current password counts like a wrong login password.
     */
    // rollbackFor wins over noRollbackFor for this subclass: no new password if restaurant-service
    // could not be told to end the old sessions.
    @Transactional(noRollbackFor = ApiException.class, rollbackFor = ServiceUnavailableException.class)
    public AuthResponse changePassword(CurrentUser me, ChangePasswordRequest req) {
        Instant now = clock.instant();
        User user = find(me.userId());
        if (user.isLocked(now)) {
            throw locked(user.getLockedUntil(), now);
        }
        if (!user.isMustChangePassword()) {
            boolean ok = req.currentPassword() != null && passwordEncoder.matches(req.currentPassword(), user.getPasswordHash());
            if (!ok) {
                countWrongPassword(user, now);
                throw ApiException.badRequest("The current password is not correct");
            }
        }
        if (passwordEncoder.matches(req.newPassword(), user.getPasswordHash())) {
            throw ApiException.badRequest("The new password must be different from the current one");
        }
        boolean wasTemporary = user.isMustChangePassword();
        user.changePassword(passwordEncoder.encode(req.newPassword()), now);
        users.clearFailedLogins(user.getId());
        revocations.pushToOtherServices(user);
        audit.record(me, AuditAction.PASSWORD_CHANGED, AuditService.USER, user.getId(),
            Map.of("afterReset", wasTemporary));
        log.info("Password changed userId={} afterReset={}", user.getId(), wasTemporary);
        return issue(user);
    }

    private void countWrongPassword(User user, Instant now) {
        users.recordFailedLogin(user.getId(), limits.maxFailedLogins(), now.plus(limits.lockDuration()));
        Instant lockedUntil = users.findLockedUntil(user.getId());
        if (lockedUntil != null && lockedUntil.isAfter(now)) {   // it was not locked before (checked above)
            log.warn("Account locked after too many wrong passwords userId={}", user.getId());
            audit.record(null, AuditAction.ACCOUNT_LOCKED, AuditService.USER, user.getId(),
                Map.of("minutes", limits.lockDuration().toMinutes()));
        }
    }

    private static ApiException locked(Instant until, Instant now) {
        long minutes = Math.max(1, (Duration.between(now, until).toSeconds() + 59) / 60);
        return new ApiException(HttpStatus.TOO_MANY_REQUESTS,
            "Too many wrong passwords. Try again in " + minutes + (minutes == 1 ? " minute." : " minutes."));
    }

    private User find(UUID id) {
        return users.findById(id).orElseThrow(() -> ApiException.notFound("User"));
    }

    private AuthResponse issue(User user) {
        TokenService.IssuedToken t = tokens.forUser(user);
        return new AuthResponse(t.token(), t.expiresAt(), UserDto.from(user));
    }
}

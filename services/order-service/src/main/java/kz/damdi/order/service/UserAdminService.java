package kz.damdi.order.service;

import java.security.SecureRandom;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.dto.CreateStaffRequest;
import kz.damdi.order.api.dto.CreateUserRequest;
import kz.damdi.order.api.dto.ResetPasswordResponse;
import kz.damdi.order.api.dto.UpdateUserRequest;
import kz.damdi.order.api.dto.UserDto;
import kz.damdi.order.audit.AuditAction;
import kz.damdi.order.audit.AuditService;
import kz.damdi.order.client.CourierClient;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.domain.User;
import kz.damdi.order.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Admin: list, create and edit users, block/unblock, reset a password. Every change is audited. */
@Service
public class UserAdminService {

    private static final Logger log = LoggerFactory.getLogger(UserAdminService.class);
    // No 0/O, 1/l/I: the admin reads it out or types it into a message.
    private static final String TEMP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    private static final int TEMP_LENGTH = 12;

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final CourierClient courierClient;
    private final TokenRevocations revocations;
    private final AuditService audit;
    private final Clock clock;
    private final SecureRandom random = new SecureRandom();

    public UserAdminService(UserRepository users, PasswordEncoder passwordEncoder, CourierClient courierClient,
                            TokenRevocations revocations, AuditService audit, Clock clock) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.courierClient = courierClient;
        this.revocations = revocations;
        this.audit = audit;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<UserDto> list(String role) {
        List<User> list = role == null || role.isBlank()
            ? users.findAllByOrderByCreatedAtDesc()
            : users.findByRoleOrderByCreatedAtDesc(role);
        return list.stream().map(UserDto::from).toList();
    }

    private static UUID ownerRestaurant(CurrentUser owner) {
        if (!owner.is(Roles.RESTAURANT_OWNER) || owner.restaurantId() == null) {
            throw ApiException.forbidden("Restaurant owner required");
        }
        return owner.restaurantId();
    }

    @Transactional(readOnly = true)
    public List<UserDto> staff(CurrentUser owner) {
        return users.findByRestaurantIdAndRoleOrderByCreatedAtDesc(ownerRestaurant(owner), Roles.RESTAURANT_STAFF)
            .stream().map(UserDto::from).toList();
    }

    @Transactional
    public ResetPasswordResponse createStaff(CreateStaffRequest request, CurrentUser owner) {
        UUID restaurantId = ownerRestaurant(owner);
        String temporary = temporaryPassword();
        createLogin(new CreateUserRequest(request.email(), temporary, request.fullName(), request.phone(),
            Roles.RESTAURANT_STAFF, restaurantId, null), owner, true);
        return new ResetPasswordResponse(temporary);
    }

    /**
     * Creates a login. For a courier, the courier profile is created in
     * courier-service first, inside our transaction: if that call fails, the user
     * is not saved either. (If our commit failed after it, the profile would be left
     * unused, and the call is idempotent on userId, so retrying is safe.)
     */
    @Transactional
    public UserDto create(CreateUserRequest req, CurrentUser admin) {
        return createLogin(req, admin, false);
    }

    private UserDto createLogin(CreateUserRequest req, CurrentUser actor, boolean temporary) {
        String email = User.normalizeEmail(req.email());
        if (users.existsByEmail(email)) {
            throw ApiException.conflict("This email is already registered");
        }
        boolean restaurantRole = Roles.RESTAURANT_STAFF.equals(req.role()) || Roles.RESTAURANT_OWNER.equals(req.role());
        if (restaurantRole && req.restaurantId() == null) {
            throw ApiException.badRequest("restaurantId is required for restaurant staff and owners");
        }
        User user = new User(email, passwordEncoder.encode(req.password()), req.fullName().trim(), req.role(),
            clock.instant());
        if (temporary) {
            user.resetPassword(user.getPasswordHash(), clock.instant());
        }
        user.setPhone(req.phone());
        if (restaurantRole) {
            user.setRestaurantId(req.restaurantId());
        }
        if (Roles.COURIER.equals(req.role())) {
            user.setCourierId(courierClient.createProfile(user.getId(), user.getFullName(), req.phone(), req.vehicle()));
        }
        users.save(user);
        Map<String, Object> details = new LinkedHashMap<>();
        details.put("role", user.getRole());
        if (user.getRestaurantId() != null) {
            details.put("restaurantId", user.getRestaurantId());
        }
        audit.record(actor, AuditAction.USER_CREATED, AuditService.USER, user.getId(), details);
        log.info("User created userId={} role={}", user.getId(), user.getRole());
        return UserDto.from(user);
    }

    /**
     * Name, phone, restaurant, and block/unblock (enabled). Blocking or moving to another
     * restaurant ends the user's sessions at once (token version, pushed to restaurant-service);
     * blocking also deactivates a courier in courier-service.
     * Audit: one USER_UPDATED with the changed field names, plus USER_BLOCKED / USER_UNBLOCKED.
     */
    @Transactional
    public UserDto update(UUID id, UpdateUserRequest req, CurrentUser admin) {
        User user = find(id);
        Instant now = clock.instant();
        List<String> changed = new ArrayList<>();
        if (req.fullName() != null && !req.fullName().trim().equals(user.getFullName())) {
            user.setFullName(req.fullName().trim());
            changed.add("fullName");
        }
        if (req.phone() != null && !req.phone().equals(user.getPhone())) {
            user.setPhone(req.phone().isBlank() ? null : req.phone().trim());
            changed.add("phone");
        }
        if (req.restaurantId() != null && !req.restaurantId().equals(user.getRestaurantId())) {
            if (!Roles.RESTAURANT_STAFF.equals(user.getRole()) && !Roles.RESTAURANT_OWNER.equals(user.getRole())) {
                throw ApiException.badRequest("Only restaurant staff and owners belong to a restaurant");
            }
            user.moveToRestaurant(req.restaurantId(), now);   // ends sessions: tokens carry the restaurant
            changed.add("restaurantId");
        }
        Boolean blockChange = null;   // true = block, false = unblock, null = no change
        if (req.enabled() != null && req.enabled() != user.isEnabled()) {
            if (!req.enabled() && user.getId().equals(admin.userId())) {
                throw ApiException.badRequest("You cannot block your own account");
            }
            blockChange = !req.enabled();
            if (blockChange) {
                user.block(now);
            } else {
                user.unblock(now);
            }
        }
        if (!changed.isEmpty()) {
            user.touch(now);
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("fields", changed);
            if (changed.contains("restaurantId")) {
                details.put("restaurantId", user.getRestaurantId());
            }
            audit.record(admin, AuditAction.USER_UPDATED, AuditService.USER, id, details);
        }
        if (blockChange != null) {
            audit.record(admin, blockChange ? AuditAction.USER_BLOCKED : AuditAction.USER_UNBLOCKED,
                AuditService.USER, id, Map.of());
        }
        if (Boolean.TRUE.equals(blockChange) || changed.contains("restaurantId")) {
            revocations.pushToOtherServices(user);
        }
        boolean courierCopyChanged = changed.contains("fullName") || changed.contains("phone");
        if (user.getCourierId() != null && (courierCopyChanged || blockChange != null)) {
            courierClient.sync(id,
                changed.contains("fullName") ? user.getFullName() : null,
                changed.contains("phone") ? (user.getPhone() == null ? "" : user.getPhone()) : null,
                blockChange == null ? null : !blockChange);
        }
        log.info("User updated by admin userId={} fields={} blocked={}", id, changed, blockChange);
        return UserDto.from(user);
    }

    /**
     * A random temporary password, returned once. The user can only use it to choose a new
     * password (mustChangePassword); existing sessions end, and a lock is lifted.
     */
    @Transactional
    public ResetPasswordResponse resetPassword(UUID id, CurrentUser admin) {
        User user = find(id);
        if (user.getId().equals(admin.userId())) {
            throw ApiException.badRequest("Change your own password on the Account page");
        }
        String temporary = temporaryPassword();
        user.resetPassword(passwordEncoder.encode(temporary), clock.instant());
        users.clearFailedLogins(id);
        revocations.pushToOtherServices(user);
        audit.record(admin, AuditAction.PASSWORD_RESET, AuditService.USER, id, Map.of());
        log.info("Password reset by admin userId={}", id);   // never the password itself
        return new ResetPasswordResponse(temporary);
    }

    String temporaryPassword() {
        StringBuilder sb = new StringBuilder(TEMP_LENGTH);
        for (int i = 0; i < TEMP_LENGTH; i++) {
            sb.append(TEMP_ALPHABET.charAt(random.nextInt(TEMP_ALPHABET.length())));
        }
        return sb.toString();
    }

    private User find(UUID id) {
        return users.findById(id).orElseThrow(() -> ApiException.notFound("User"));
    }
}

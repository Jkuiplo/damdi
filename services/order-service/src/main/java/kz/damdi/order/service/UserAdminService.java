package kz.damdi.order.service;

import java.time.Clock;
import java.util.List;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.dto.CreateUserRequest;
import kz.damdi.order.api.dto.UpdateUserRequest;
import kz.damdi.order.api.dto.UserDto;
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

/** Admin: list, create, enable/disable users. */
@Service
public class UserAdminService {

    private static final Logger log = LoggerFactory.getLogger(UserAdminService.class);

    private final UserRepository users;
    private final PasswordEncoder passwordEncoder;
    private final CourierClient courierClient;
    private final Clock clock;

    public UserAdminService(UserRepository users, PasswordEncoder passwordEncoder, CourierClient courierClient,
                            Clock clock) {
        this.users = users;
        this.passwordEncoder = passwordEncoder;
        this.courierClient = courierClient;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<UserDto> list(String role) {
        List<User> list = role == null || role.isBlank()
            ? users.findAllByOrderByCreatedAtDesc()
            : users.findByRoleOrderByCreatedAtDesc(role);
        return list.stream().map(UserDto::from).toList();
    }

    /**
     * Creates a login. For a courier, the courier profile is created in
     * courier-service first, inside our transaction: if that call fails, the user
     * is not saved either. (If our commit failed after it, the profile would be left
     * unused, and the call is idempotent on userId, so retrying is safe.)
     */
    @Transactional
    public UserDto create(CreateUserRequest req) {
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
        user.setPhone(req.phone());
        if (restaurantRole) {
            user.setRestaurantId(req.restaurantId());
        }
        if (Roles.COURIER.equals(req.role())) {
            user.setCourierId(courierClient.createProfile(user.getId(), user.getFullName(), req.phone(), req.vehicle()));
        }
        users.save(user);
        log.info("User created by admin userId={} role={}", user.getId(), user.getRole());
        return UserDto.from(user);
    }

    @Transactional
    public UserDto update(UUID id, UpdateUserRequest req, CurrentUser admin) {
        User user = users.findById(id).orElseThrow(() -> ApiException.notFound("User"));
        if (req.fullName() != null) {
            user.setFullName(req.fullName().trim());
        }
        if (req.phone() != null) {
            user.setPhone(req.phone());
        }
        if (req.restaurantId() != null) {
            if (!Roles.RESTAURANT_STAFF.equals(user.getRole()) && !Roles.RESTAURANT_OWNER.equals(user.getRole())) {
                throw ApiException.badRequest("Only restaurant staff and owners belong to a restaurant");
            }
            user.setRestaurantId(req.restaurantId());
        }
        if (req.enabled() != null) {
            if (!req.enabled() && user.getId().equals(admin.userId())) {
                throw ApiException.badRequest("You cannot disable your own account");
            }
            // Note: a disabled user's existing token stays valid until it expires (stateless JWT, max 2h).
            user.setEnabled(req.enabled());
        }
        log.info("User updated by admin userId={}", id);
        return UserDto.from(user);
    }
}

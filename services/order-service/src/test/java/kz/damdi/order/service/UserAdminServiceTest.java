package kz.damdi.order.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.dto.CreateStaffRequest;
import kz.damdi.order.api.dto.UpdateUserRequest;
import kz.damdi.order.audit.AuditAction;
import kz.damdi.order.audit.AuditService;
import kz.damdi.order.client.CourierClient;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.domain.User;
import kz.damdi.order.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;

class UserAdminServiceTest {

    static final Instant NOW = Instant.parse("2026-01-01T10:00:00Z");

    UserRepository users = mock(UserRepository.class);
    CourierClient courierClient = mock(CourierClient.class);
    TokenRevocations revocations = mock(TokenRevocations.class);
    AuditService audit = mock(AuditService.class);
    PasswordEncoder encoder = new BCryptPasswordEncoder(4);
    UserAdminService service;
    User courier;
    CurrentUser admin = new CurrentUser(UUID.randomUUID().toString(), Roles.ADMIN, null, null);

    @BeforeEach
    void setUp() {
        service = new UserAdminService(users, encoder, courierClient, revocations, audit, Clock.fixed(NOW, ZoneOffset.UTC));
        courier = new User("c@damdi.kz", encoder.encode("demo1234"), "Timur", Roles.COURIER, NOW);
        courier.setCourierId(UUID.randomUUID());
        when(users.findById(courier.getId())).thenReturn(Optional.of(courier));
    }

    @Test
    void ownerCreatesOnlyStaffInOwnRestaurantWithTemporaryPassword() {
        var owner = new CurrentUser(UUID.randomUUID().toString(), Roles.RESTAURANT_OWNER, UUID.randomUUID(), null);
        var result = service.createStaff(new CreateStaffRequest("Kitchen@damdi.kz", "New", null), owner);
        var saved = org.mockito.ArgumentCaptor.forClass(User.class);
        verify(users).save(saved.capture());
        var employee = saved.getValue();
        assertThat(employee.getEmail()).isEqualTo("kitchen@damdi.kz");
        assertThat(employee.getRestaurantId()).isEqualTo(owner.restaurantId());
        assertThat(employee.getRole()).isEqualTo(Roles.RESTAURANT_STAFF);
        assertThat(employee.isMustChangePassword()).isTrue();
        assertThat(encoder.matches(result.temporaryPassword(), employee.getPasswordHash())).isTrue();
        verify(audit).record(owner, AuditAction.USER_CREATED, AuditService.USER, employee.getId(),
            Map.of("role", Roles.RESTAURANT_STAFF, "restaurantId", owner.restaurantId()));
        service.staff(owner);
        verify(users).findByRestaurantIdAndRoleOrderByCreatedAtDesc(owner.restaurantId(), Roles.RESTAURANT_STAFF);
    }

    @Test
    void missingOwnerScopeAndDuplicateAccountsCannotCreateStaff() {
        var req = new CreateStaffRequest("existing@damdi.kz", "Name", null);
        var owner = new CurrentUser(admin.subject(), Roles.RESTAURANT_OWNER, null, null);
        assertThatThrownBy(() -> service.createStaff(req, owner)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.staff(admin)).isInstanceOf(ApiException.class);
        when(users.existsByEmail(req.email())).thenReturn(true);
        var scoped = new CurrentUser(admin.subject(), Roles.RESTAURANT_OWNER, UUID.randomUUID(), null);
        assertThatThrownBy(() -> service.createStaff(req, scoped)).isInstanceOf(ApiException.class);
        verify(users, never()).save(any());
    }

    static UpdateUserRequest enabled(boolean on) {
        return new UpdateUserRequest(null, null, on, null);
    }

    @Test
    void blockingEndsSessionsDeactivatesTheCourierAndIsAudited() {
        int before = courier.getTokenVersion();
        service.update(courier.getId(), enabled(false), admin);
        assertThat(courier.isEnabled()).isFalse();
        assertThat(courier.getTokenVersion()).isEqualTo(before + 1);
        verify(courierClient).sync(courier.getId(), null, null, false);
        verify(audit).record(admin, AuditAction.USER_BLOCKED, AuditService.USER, courier.getId(), Map.of());
        verify(audit, never()).record(any(), eq(AuditAction.USER_UPDATED), any(), any(), any());
    }

    @Test
    void unblockingReactivatesButKeepsTheTokenVersion() {
        courier.block(NOW);
        int before = courier.getTokenVersion();
        service.update(courier.getId(), enabled(true), admin);
        assertThat(courier.isEnabled()).isTrue();
        assertThat(courier.getTokenVersion()).isEqualTo(before);
        verify(courierClient).sync(courier.getId(), null, null, true);
        verify(audit).record(admin, AuditAction.USER_UNBLOCKED, AuditService.USER, courier.getId(), Map.of());
    }

    @Test
    void sendingTheSameStateChangesNothing() {
        service.update(courier.getId(), enabled(true), admin);
        verify(audit, never()).record(any(), any(), any(), any(), any());
        verify(courierClient, never()).sync(any(), any(), any(), any());
    }

    @Test
    void anAdminCannotBlockThemselves() {
        User me = new User("admin@damdi.kz", "x", "Admin", Roles.ADMIN, NOW);
        when(users.findById(me.getId())).thenReturn(Optional.of(me));
        CurrentUser self = new CurrentUser(me.getId().toString(), Roles.ADMIN, null, null);
        assertThatThrownBy(() -> service.update(me.getId(), enabled(false), self)).hasMessageContaining("own account");
    }

    @Test
    void blockingAndResettingTellRestaurantServiceToo() {
        service.update(courier.getId(), enabled(false), admin);
        verify(revocations).pushToOtherServices(courier);     // TokenRevocations decides by role
        service.update(courier.getId(), enabled(true), admin);
        verify(revocations).pushToOtherServices(courier);     // unblocking revokes nothing: still once
        service.resetPassword(courier.getId(), admin);
        verify(revocations, times(2)).pushToOtherServices(courier);
    }

    @Test
    void movingStaffToAnotherRestaurantEndsTheirSessions() {
        User staff = new User("s@damdi.kz", encoder.encode("demo1234"), "Daniyar", Roles.RESTAURANT_STAFF, NOW);
        staff.setRestaurantId(UUID.randomUUID());
        when(users.findById(staff.getId())).thenReturn(Optional.of(staff));
        UUID other = UUID.randomUUID();
        int before = staff.getTokenVersion();
        service.update(staff.getId(), new UpdateUserRequest(null, null, null, other), admin);
        assertThat(staff.getRestaurantId()).isEqualTo(other);
        assertThat(staff.getTokenVersion()).isEqualTo(before + 1);  // old tokens still name the old restaurant
        verify(revocations).pushToOtherServices(staff);
    }

    @Test
    void editsAreAuditedByFieldName() {
        service.update(courier.getId(), new UpdateUserRequest("Timur K", "+77010000099", null, null), admin);
        verify(audit).record(admin, AuditAction.USER_UPDATED, AuditService.USER, courier.getId(),
            Map.of("fields", List.of("fullName", "phone")));
        verify(courierClient).sync(courier.getId(), "Timur K", "+77010000099", null);
    }

    @Test
    void resetGivesAOneTimeTemporaryPassword() {
        int before = courier.getTokenVersion();
        String temporary = service.resetPassword(courier.getId(), admin).temporaryPassword();

        assertThat(temporary).hasSize(12).matches("[A-HJ-NP-Za-km-z2-9]+");   // no 0/O/1/l/I
        assertThat(encoder.matches(temporary, courier.getPasswordHash())).isTrue();
        assertThat(courier.isMustChangePassword()).isTrue();
        assertThat(courier.getTokenVersion()).isEqualTo(before + 1);
        verify(users).clearFailedLogins(courier.getId());     // also lifts a lock
        verify(audit).record(admin, AuditAction.PASSWORD_RESET, AuditService.USER, courier.getId(), Map.of());
    }

    @Test
    void temporaryPasswordsDiffer() {
        assertThat(service.temporaryPassword()).isNotEqualTo(service.temporaryPassword());
    }

    @Test
    void anAdminResetsTheirOwnPasswordOnTheAccountPage() {
        User me = new User("admin@damdi.kz", "x", "Admin", Roles.ADMIN, NOW);
        when(users.findById(me.getId())).thenReturn(Optional.of(me));
        CurrentUser self = new CurrentUser(me.getId().toString(), Roles.ADMIN, null, null);
        assertThatThrownBy(() -> service.resetPassword(me.getId(), self)).hasMessageContaining("Account page");
    }
}

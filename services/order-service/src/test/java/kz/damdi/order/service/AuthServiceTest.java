package kz.damdi.order.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.ArgumentMatchers.isNull;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.lang.reflect.Field;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.ServiceUnavailableException;
import kz.damdi.order.api.dto.ChangePasswordRequest;
import kz.damdi.order.api.dto.LoginRequest;
import kz.damdi.order.api.dto.UpdateProfileRequest;
import kz.damdi.order.audit.AuditAction;
import kz.damdi.order.audit.AuditService;
import kz.damdi.order.client.CourierClient;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.config.DamdiProperties;
import kz.damdi.order.config.TokenService;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.domain.User;
import kz.damdi.order.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Nested;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.transaction.annotation.Transactional;

class AuthServiceTest {

    static final Instant NOW = Instant.parse("2026-01-01T10:00:00Z");
    static final String PASSWORD = "demo1234";

    UserRepository users = mock(UserRepository.class);
    TokenService tokens = mock(TokenService.class);
    AuditService audit = mock(AuditService.class);
    CourierClient courierClient = mock(CourierClient.class);
    TokenRevocations revocations = mock(TokenRevocations.class);
    PasswordEncoder encoder = new BCryptPasswordEncoder(4);   // low cost: fast tests
    AuthService service;
    User user;

    @BeforeEach
    void setUp() {
        var props = new DamdiProperties(null, null, null, null, new DamdiProperties.Accounts(5, Duration.ofMinutes(15)));
        service = new AuthService(users, encoder, tokens, audit, courierClient, revocations, props,
            Clock.fixed(NOW, ZoneOffset.UTC));
        user = new User("a@damdi.kz", encoder.encode(PASSWORD), "Aigerim", Roles.CUSTOMER, NOW.minusSeconds(3600));
        when(users.findByEmail("a@damdi.kz")).thenReturn(Optional.of(user));
        when(users.findById(user.getId())).thenReturn(Optional.of(user));
        when(tokens.forUser(any())).thenReturn(new TokenService.IssuedToken("token", NOW.plusSeconds(7200)));
    }

    CurrentUser me() {
        return new CurrentUser(user.getId().toString(), user.getRole(), null, null);
    }

    static void set(User u, String field, Object value) throws Exception {   // columns only the DB changes
        Field f = User.class.getDeclaredField(field);
        f.setAccessible(true);
        f.set(u, value);
    }

    static HttpStatus status(Throwable e) {
        return HttpStatus.valueOf(((ApiException) e).getStatusCode().value());
    }

    @Nested
    class Login {

        @Test
        void rightPasswordGivesAToken() {
            assertThat(service.login(new LoginRequest("A@damdi.kz ", PASSWORD)).token()).isEqualTo("token");
            verify(users, never()).recordFailedLogin(any(), anyInt(), any());
        }

        @Test
        void wrongPasswordIsCountedAtomically() {
            assertThatThrownBy(() -> service.login(new LoginRequest("a@damdi.kz", "nope")))
                .satisfies(e -> assertThat(status(e)).isEqualTo(HttpStatus.UNAUTHORIZED));
            verify(users).recordFailedLogin(user.getId(), 5, NOW.plus(Duration.ofMinutes(15)));
            verify(audit, never()).record(any(), any(), any(), any(), any());
        }

        @Test
        void theWrongPasswordThatLocksTheAccountIsAudited() {
            when(users.findLockedUntil(user.getId())).thenReturn(NOW.plus(Duration.ofMinutes(15)));
            assertThatThrownBy(() -> service.login(new LoginRequest("a@damdi.kz", "nope")))
                .satisfies(e -> assertThat(status(e)).isEqualTo(HttpStatus.UNAUTHORIZED));
            verify(audit).record(isNull(), eq(AuditAction.ACCOUNT_LOCKED), eq(AuditService.USER), eq(user.getId()),
                eq(Map.of("minutes", 15L)));
        }

        @Test
        void lockedAccountIsRefusedEvenWithTheRightPassword() throws Exception {
            set(user, "lockedUntil", NOW.plus(Duration.ofMinutes(10)));
            assertThatThrownBy(() -> service.login(new LoginRequest("a@damdi.kz", PASSWORD)))
                .satisfies(e -> assertThat(status(e)).isEqualTo(HttpStatus.TOO_MANY_REQUESTS))
                .hasMessageContaining("10 minutes");
            verify(users, never()).recordFailedLogin(any(), anyInt(), any());
        }

        @Test
        void anExpiredLockNoLongerCountsAndIsCleared() throws Exception {
            set(user, "lockedUntil", NOW.minusSeconds(1));
            assertThat(service.login(new LoginRequest("a@damdi.kz", PASSWORD)).token()).isEqualTo("token");
            verify(users).clearFailedLogins(user.getId());
        }

        @Test
        void blockedUserWithTheRightPasswordIsToldSo() {
            user.block(NOW);
            assertThatThrownBy(() -> service.login(new LoginRequest("a@damdi.kz", PASSWORD)))
                .satisfies(e -> assertThat(status(e)).isEqualTo(HttpStatus.FORBIDDEN))
                .hasMessageContaining("blocked");
        }

        @Test
        void blockedUserWithAWrongPasswordGetsTheUsualAnswer() {
            user.block(NOW);
            assertThatThrownBy(() -> service.login(new LoginRequest("a@damdi.kz", "nope")))
                .satisfies(e -> assertThat(status(e)).isEqualTo(HttpStatus.UNAUTHORIZED));
        }

        @Test
        void unknownEmailIsTheSameAnswerAndCountsNothing() {
            assertThatThrownBy(() -> service.login(new LoginRequest("who@damdi.kz", PASSWORD)))
                .satisfies(e -> assertThat(status(e)).isEqualTo(HttpStatus.UNAUTHORIZED))
                .hasMessage(new ApiException(HttpStatus.UNAUTHORIZED, "Invalid email or password").getMessage());
            verify(users, never()).recordFailedLogin(any(), anyInt(), any());
        }
    }

    @Nested
    class ChangePassword {

        @Test
        void needsTheCurrentPassword() {
            assertThatThrownBy(() -> service.changePassword(me(), new ChangePasswordRequest("nope", "new-password-1")))
                .satisfies(e -> assertThat(status(e)).isEqualTo(HttpStatus.BAD_REQUEST));
            assertThatThrownBy(() -> service.changePassword(me(), new ChangePasswordRequest(null, "new-password-1")))
                .satisfies(e -> assertThat(status(e)).isEqualTo(HttpStatus.BAD_REQUEST));
            verify(users, org.mockito.Mockito.times(2)).recordFailedLogin(eq(user.getId()), eq(5), any());
            assertThat(encoder.matches(PASSWORD, user.getPasswordHash())).isTrue();
        }

        @Test
        void newPasswordMustDiffer() {
            assertThatThrownBy(() -> service.changePassword(me(), new ChangePasswordRequest(PASSWORD, PASSWORD)))
                .hasMessageContaining("different");
        }

        @Test
        void changesTheHashEndsOtherSessionsAndIsAudited() {
            int before = user.getTokenVersion();
            assertThat(service.changePassword(me(), new ChangePasswordRequest(PASSWORD, "new-password-1")).token())
                .isEqualTo("token");
            assertThat(encoder.matches("new-password-1", user.getPasswordHash())).isTrue();
            assertThat(user.getTokenVersion()).isEqualTo(before + 1);
            assertThat(user.getPasswordChangedAt()).isEqualTo(NOW);
            verify(users).clearFailedLogins(user.getId());
            verify(revocations).pushToOtherServices(user);
            verify(audit).record(any(), eq(AuditAction.PASSWORD_CHANGED), eq(AuditService.USER), eq(user.getId()),
                eq(Map.of("afterReset", false)));
        }

        @Test
        void isRolledBackWhenRestaurantServiceCannotBeTold() throws Exception {
            // A wrong password is saved although we answer with an error (noRollbackFor), but a
            // new password that restaurant-service did not hear about must not be: rollbackFor wins.
            Transactional tx = AuthService.class.getMethod("changePassword", CurrentUser.class, ChangePasswordRequest.class)
                .getAnnotation(Transactional.class);
            assertThat(tx.noRollbackFor()).containsExactly(ApiException.class);
            assertThat(tx.rollbackFor()).containsExactly(ServiceUnavailableException.class);
            assertThat(ServiceUnavailableException.class).isAssignableTo(ApiException.class);
        }

        @Test
        void afterAnAdminResetTheCurrentPasswordIsNotAskedAgain() {
            user.resetPassword(encoder.encode("Temp12345678"), NOW);
            service.changePassword(me(), new ChangePasswordRequest(null, "new-password-1"));
            assertThat(user.isMustChangePassword()).isFalse();
            assertThat(encoder.matches("new-password-1", user.getPasswordHash())).isTrue();
        }

        @Test
        void lockedAccountCannotChangeIt() throws Exception {
            set(user, "lockedUntil", NOW.plusSeconds(60));
            assertThatThrownBy(() -> service.changePassword(me(), new ChangePasswordRequest(PASSWORD, "new-password-1")))
                .satisfies(e -> assertThat(status(e)).isEqualTo(HttpStatus.TOO_MANY_REQUESTS));
        }
    }

    @Nested
    class Profile {

        @Test
        void changedFieldNamesAreAuditedNotTheValues() {
            service.updateProfile(me(), new UpdateProfileRequest(" Aigerim B ", "+77011112233"));
            assertThat(user.getFullName()).isEqualTo("Aigerim B");
            assertThat(user.getPhone()).isEqualTo("+77011112233");
            verify(audit).record(any(), eq(AuditAction.PROFILE_UPDATED), eq(AuditService.USER), eq(user.getId()),
                eq(Map.of("fields", List.of("fullName", "phone"))));
            verify(courierClient, never()).sync(any(), any(), any(), any());
        }

        @Test
        void nothingChangedNothingAudited() {
            service.updateProfile(me(), new UpdateProfileRequest("Aigerim", null));
            verify(audit, never()).record(any(), any(), any(), any(), any());
        }

        @Test
        void emptyPhoneRemovesIt() {
            user.setPhone("+77010000000");
            service.updateProfile(me(), new UpdateProfileRequest(null, ""));
            assertThat(user.getPhone()).isNull();
        }

        @Test
        void aCouriersPublicCopyIsUpdatedToo() {
            UUID courierId = UUID.randomUUID();
            user.setCourierId(courierId);
            service.updateProfile(me(), new UpdateProfileRequest("Timur", null));
            verify(courierClient).sync(user.getId(), "Timur", "", null);
        }
    }
}

package kz.damdi.order.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.order.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

class TokenVersionValidatorTest {

    UserRepository users = mock(UserRepository.class);
    TokenVersionValidator validator = new TokenVersionValidator(users);
    UUID userId = UUID.randomUUID();

    Jwt token(String role, Integer ver) {
        Jwt.Builder b = Jwt.withTokenValue("t").header("alg", "HS256").subject(userId.toString()).claim("role", role)
            .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(60));
        if (ver != null) {
            b.claim("ver", ver.longValue());   // JSON numbers come back as Long
        }
        return b.build();
    }

    void inDb(boolean enabled, int version) {
        when(users.findTokenState(userId)).thenReturn(Optional.of(new UserRepository.TokenState() {
            public boolean isEnabled() { return enabled; }
            public int getTokenVersion() { return version; }
        }));
    }

    @Test
    void currentVersionPasses() {
        inDb(true, 3);
        assertThat(validator.validate(token("CUSTOMER", 3)).hasErrors()).isFalse();
    }

    @Test
    void olderVersionIsRefused() {
        inDb(true, 4);
        assertThat(validator.validate(token("CUSTOMER", 3)).hasErrors()).isTrue();
    }

    @Test
    void blockedUserIsRefused() {
        inDb(false, 3);
        assertThat(validator.validate(token("CUSTOMER", 3)).hasErrors()).isTrue();
    }

    @Test
    void deletedUserIsRefused() {
        when(users.findTokenState(userId)).thenReturn(Optional.empty());
        assertThat(validator.validate(token("CUSTOMER", 0)).hasErrors()).isTrue();
    }

    @Test
    void tokensFromBeforeThisCheckCountAsVersionZero() {
        inDb(true, 0);
        assertThat(validator.validate(token("CUSTOMER", null)).hasErrors()).isFalse();
    }

    @Test
    void serviceTokensAreNotUsers() {
        Jwt service = Jwt.withTokenValue("t").header("alg", "HS256").subject("courier-service").claim("role", "SERVICE")
            .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(60)).build();
        assertThat(validator.validate(service).hasErrors()).isFalse();
        verifyNoInteractions(users);
    }
}

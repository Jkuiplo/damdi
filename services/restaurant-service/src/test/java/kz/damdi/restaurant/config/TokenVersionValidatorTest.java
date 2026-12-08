package kz.damdi.restaurant.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;

class TokenVersionValidatorTest {

    private final TokenVersions versions = mock(TokenVersions.class);
    private final TokenVersionValidator validator = new TokenVersionValidator(versions);
    private final UUID user = UUID.randomUUID();

    private Jwt token(String role, Integer ver) {
        Jwt.Builder b = Jwt.withTokenValue("t").header("alg", "HS256").subject(user.toString()).claim("role", role)
            .issuedAt(Instant.now()).expiresAt(Instant.now().plusSeconds(60));
        if (ver != null) {
            b.claim("ver", ver);
        }
        return b.build();
    }

    @Test
    void userWithoutRevocationsIsAccepted() {
        when(versions.find(user)).thenReturn(Optional.empty());
        assertThat(validator.validate(token(Roles.RESTAURANT_OWNER, null)).hasErrors()).isFalse();
    }

    @Test
    void tokensOlderThanThePushedVersionAreRefused() {
        when(versions.find(user)).thenReturn(Optional.of(2));
        assertThat(validator.validate(token(Roles.RESTAURANT_OWNER, 1)).hasErrors()).isTrue();
        assertThat(validator.validate(token(Roles.RESTAURANT_OWNER, null)).hasErrors()).isTrue();   // no ver = 0
        assertThat(validator.validate(token(Roles.RESTAURANT_OWNER, 2)).hasErrors()).isFalse();    // the new login
    }

    @Test
    void serviceTokensAreNotChecked() {
        assertThat(validator.validate(token(Roles.SERVICE, null)).hasErrors()).isFalse();
    }
}

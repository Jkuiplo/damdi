package kz.damdi.order.config;

import java.util.UUID;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.repository.UserRepository;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2ErrorCodes;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * Makes "block" and "change password" take effect at once in order-service: a user token is
 * accepted only while the user is enabled and the token's "ver" equals users.token_version.
 * One primary-key lookup per request. Tokens from before this check have no "ver": they count
 * as version 0, which every existing user has, so nobody is logged out by the upgrade.
 * The other two services cannot do this (they have no users table): there a blocked user's
 * token works until it expires (max JWT_TTL). See docs/architecture.md#auth.
 */
@Component
public class TokenVersionValidator implements OAuth2TokenValidator<Jwt> {

    private static final OAuth2Error REVOKED =
        new OAuth2Error(OAuth2ErrorCodes.INVALID_TOKEN, "This session has ended. Please log in again.", null);

    private final UserRepository users;

    public TokenVersionValidator(UserRepository users) {
        this.users = users;
    }

    @Override
    public OAuth2TokenValidatorResult validate(Jwt jwt) {
        if (Roles.SERVICE.equals(jwt.getClaimAsString("role"))) {
            return OAuth2TokenValidatorResult.success();
        }
        UUID userId;
        try {
            userId = UUID.fromString(jwt.getSubject());
        } catch (IllegalArgumentException | NullPointerException e) {
            return OAuth2TokenValidatorResult.failure(REVOKED);
        }
        Number ver = jwt.getClaim(TokenService.VERSION_CLAIM);
        int tokenVersion = ver == null ? 0 : ver.intValue();
        return users.findTokenState(userId)
            .filter(state -> state.isEnabled() && state.getTokenVersion() == tokenVersion)
            .map(state -> OAuth2TokenValidatorResult.success())
            .orElseGet(() -> OAuth2TokenValidatorResult.failure(REVOKED));
    }
}

package kz.damdi.restaurant.config;

import java.util.UUID;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2ErrorCodes;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.stereotype.Component;

/**
 * Makes "block", "change password" and "moved to another restaurant" take effect at once here
 * too: a user token whose "ver" is lower than the version order-service pushed is refused.
 * One primary-key lookup per request with a token. Tokens without "ver" count as 0.
 */
@Component
public class TokenVersionValidator implements OAuth2TokenValidator<Jwt> {

    static final String VERSION_CLAIM = "ver";
    private static final OAuth2Error REVOKED =
        new OAuth2Error(OAuth2ErrorCodes.INVALID_TOKEN, "This session has ended. Please log in again.", null);

    private final TokenVersions versions;

    public TokenVersionValidator(TokenVersions versions) {
        this.versions = versions;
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
        Number ver = jwt.getClaim(VERSION_CLAIM);
        int tokenVersion = ver == null ? 0 : ver.intValue();
        boolean revoked = versions.find(userId).map(current -> tokenVersion < current).orElse(false);
        return revoked ? OAuth2TokenValidatorResult.failure(REVOKED) : OAuth2TokenValidatorResult.success();
    }
}

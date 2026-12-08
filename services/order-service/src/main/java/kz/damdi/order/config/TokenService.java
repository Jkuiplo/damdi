package kz.damdi.order.config;

import java.time.Instant;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.domain.User;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Component;

/** Creates signed JWTs: user tokens at login, and short-lived SERVICE tokens for our own outgoing calls. */
@Component
public class TokenService {

    public static final String SERVICE_NAME = "order-service";
    public static final String VERSION_CLAIM = "ver";

    private final JwtEncoder encoder;
    private final DamdiProperties props;

    public TokenService(JwtEncoder encoder, DamdiProperties props) {
        this.encoder = encoder;
        this.props = props;
    }

    public record IssuedToken(String token, Instant expiresAt) {
    }

    /**
     * Claims: sub=user id, role, and restaurantId/courierId when the user has one. No personal data.
     * Also ver (the user's token version; raised on block and password change, see TokenVersionValidator)
     * and, only after an admin password reset, pwdChange=true (see SecurityConfig.PASSWORD_CHANGE_REQUIRED).
     */
    public IssuedToken forUser(User user) {
        Instant now = Instant.now();
        Instant exp = now.plus(props.jwt().tokenTtl());
        JwtClaimsSet.Builder claims = JwtClaimsSet.builder()
            .issuer(props.jwt().issuer())
            .subject(user.getId().toString())
            .issuedAt(now)
            .expiresAt(exp)
            .claim("role", user.getRole())
            .claim(VERSION_CLAIM, user.getTokenVersion());
        if (user.isMustChangePassword()) {
            claims.claim("pwdChange", true);
        }
        if (user.getRestaurantId() != null) {
            claims.claim("restaurantId", user.getRestaurantId().toString());
        }
        if (user.getCourierId() != null) {
            claims.claim("courierId", user.getCourierId().toString());
        }
        return new IssuedToken(encode(claims.build()), exp);
    }

    public String forService() {
        Instant now = Instant.now();
        return encode(JwtClaimsSet.builder()
            .issuer(props.jwt().issuer())
            .subject(SERVICE_NAME)
            .issuedAt(now)
            .expiresAt(now.plus(props.jwt().serviceTokenTtl()))
            .claim("role", Roles.SERVICE)
            .build());
    }

    private String encode(JwtClaimsSet claims) {
        JwsHeader header = JwsHeader.with(MacAlgorithm.HS256).build();
        return encoder.encode(JwtEncoderParameters.from(header, claims)).getTokenValue();
    }
}

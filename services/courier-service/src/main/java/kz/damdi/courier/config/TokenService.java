package kz.damdi.courier.config;

import java.time.Instant;
import kz.damdi.courier.domain.Roles;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.JwsHeader;
import org.springframework.security.oauth2.jwt.JwtClaimsSet;
import org.springframework.security.oauth2.jwt.JwtEncoder;
import org.springframework.security.oauth2.jwt.JwtEncoderParameters;
import org.springframework.stereotype.Component;

/** Signs short-lived SERVICE tokens for our calls to order-service's /internal API. */
@Component
public class TokenService {

    public static final String SERVICE_NAME = "courier-service";

    private final JwtEncoder encoder;
    private final DamdiProperties props;

    public TokenService(JwtEncoder encoder, DamdiProperties props) {
        this.encoder = encoder;
        this.props = props;
    }

    public String forService() {
        Instant now = Instant.now();
        JwtClaimsSet claims = JwtClaimsSet.builder()
            .issuer(props.jwt().issuer())
            .subject(SERVICE_NAME)
            .issuedAt(now)
            .expiresAt(now.plus(props.jwt().serviceTokenTtl()))
            .claim("role", Roles.SERVICE)
            .build();
        return encoder.encode(JwtEncoderParameters.from(JwsHeader.with(MacAlgorithm.HS256).build(), claims))
            .getTokenValue();
    }
}

package kz.damdi.restaurant.config;

import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.authorization.AuthenticatedAuthorizationManager;
import org.springframework.security.authorization.AuthorityAuthorizationManager;
import org.springframework.security.authorization.AuthorizationManager;
import org.springframework.security.authorization.AuthorizationManagers;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.jose.jws.MacAlgorithm;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.security.oauth2.jwt.JwtDecoder;
import org.springframework.security.oauth2.jwt.JwtValidators;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;

/**
 * Stateless JWT security. Tokens are issued by order-service and signed with the
 * shared HS256 secret; this service only verifies them. The "role" claim becomes
 * a Spring authority, e.g. role=ADMIN -> ROLE_ADMIN, so @PreAuthorize("hasRole('ADMIN')") works.
 */
@Configuration
@EnableMethodSecurity
public class SecurityConfig {

    /**
     * Given to tokens carrying "pwdChange": true, i.e. issued for a temporary password set by an
     * admin. Such a token may only read /api/auth/me and set a new password (order-service).
     */
    public static final String PASSWORD_CHANGE_REQUIRED = "PASSWORD_CHANGE_REQUIRED";

    /**
     * Any logged-in user, but not a service token: those are minted only for the
     * /internal/** calls between our services and have no business on the public API.
     * Also not a token for a temporary password (see PASSWORD_CHANGE_REQUIRED).
     */
    private static final AuthorizationManager<RequestAuthorizationContext> USER = AuthorizationManagers.allOf(
        AuthenticatedAuthorizationManager.authenticated(),
        AuthorizationManagers.not(AuthorityAuthorizationManager.hasRole(Roles.SERVICE)),
        AuthorizationManagers.not(AuthorityAuthorizationManager.hasAuthority(PASSWORD_CHANGE_REQUIRED)));

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            .csrf(csrf -> csrf.disable())          // no cookies/sessions, so no CSRF risk
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/actuator/**").permitAll()   // management port only, not routed by the gateway
                .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                .requestMatchers("/api/restaurants/*/translations").access(AuthorizationManagers.allOf(USER,
                    AuthorityAuthorizationManager.hasAnyRole("ADMIN", "RESTAURANT_OWNER")))
                .requestMatchers(HttpMethod.GET, "/api/restaurants/**").permitAll() // browsing needs no login
                .requestMatchers("/internal/**").hasRole(Roles.SERVICE)
                .anyRequest().access(USER))
            .oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()));
        return http.build();
    }

    @Bean
    JwtDecoder jwtDecoder(@Value("${damdi.jwt.secret}") String secret,
                          @Value("${damdi.jwt.issuer}") String issuer,
                          ObjectProvider<TokenVersionValidator> tokenVersion) {
        if (secret.getBytes(StandardCharsets.UTF_8).length < 32) {
            throw new IllegalStateException("JWT_SECRET must be at least 32 bytes for HS256");
        }
        SecretKey key = new SecretKeySpec(secret.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        NimbusJwtDecoder decoder = NimbusJwtDecoder.withSecretKey(key).macAlgorithm(MacAlgorithm.HS256).build();
        // Default validators check exp/nbf; we also require our own issuer, and a token version
        // that order-service has not revoked (missing only in web-layer test slices: no database).
        List<OAuth2TokenValidator<Jwt>> validators = new ArrayList<>();
        validators.add(JwtValidators.createDefaultWithIssuer(issuer));
        tokenVersion.ifAvailable(validators::add);
        decoder.setJwtValidator(new DelegatingOAuth2TokenValidator<>(validators));
        return decoder;
    }

    @Bean
    JwtAuthenticationConverter jwtAuthenticationConverter() {
        JwtGrantedAuthoritiesConverter roles = new JwtGrantedAuthoritiesConverter();
        roles.setAuthoritiesClaimName("role");
        roles.setAuthorityPrefix("ROLE_");
        JwtAuthenticationConverter converter = new JwtAuthenticationConverter();
        converter.setJwtGrantedAuthoritiesConverter(jwt -> {
            List<GrantedAuthority> authorities = new ArrayList<>(roles.convert(jwt));
            if (Boolean.TRUE.equals(jwt.getClaimAsBoolean("pwdChange"))) {
                authorities.add(new SimpleGrantedAuthority(PASSWORD_CHANGE_REQUIRED));
            }
            return authorities;
        });
        return converter;
    }
}

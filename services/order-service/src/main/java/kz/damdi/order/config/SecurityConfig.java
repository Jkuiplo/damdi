package kz.damdi.order.config;

import java.util.ArrayList;
import java.util.List;
import kz.damdi.order.domain.Roles;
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
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.oauth2.server.resource.authentication.JwtAuthenticationConverter;
import org.springframework.security.oauth2.server.resource.authentication.JwtGrantedAuthoritiesConverter;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.security.web.access.intercept.RequestAuthorizationContext;

/** Stateless JWT security; the "role" claim becomes ROLE_<role> for @PreAuthorize. */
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

    /** An admin, with a normal (not temporary) password. */
    private static final AuthorizationManager<RequestAuthorizationContext> ADMIN = AuthorizationManagers.allOf(
        AuthorityAuthorizationManager.hasRole(Roles.ADMIN),
        AuthorizationManagers.not(AuthorityAuthorizationManager.hasAuthority(PASSWORD_CHANGE_REQUIRED)));

    private static final AuthorizationManager<RequestAuthorizationContext> USER_WITH_TEMPORARY_PASSWORD =
        AuthorizationManagers.allOf(
            AuthenticatedAuthorizationManager.authenticated(),
            AuthorizationManagers.not(AuthorityAuthorizationManager.hasRole(Roles.SERVICE)));

    @Bean
    SecurityFilterChain securityFilterChain(HttpSecurity http) throws Exception {
        http
            .csrf(csrf -> csrf.disable())
            .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
            .authorizeHttpRequests(auth -> auth
                .requestMatchers("/actuator/**").permitAll()
                .requestMatchers("/v3/api-docs/**", "/swagger-ui/**", "/swagger-ui.html").permitAll()
                .requestMatchers(HttpMethod.POST, "/api/auth/login", "/api/auth/register", "/api/partner-requests")
                .permitAll()
                .requestMatchers("/internal/**").hasRole(Roles.SERVICE)
                .requestMatchers("/api/admin/**").access(ADMIN)
                // the only two calls a token for a temporary password may make
                .requestMatchers(HttpMethod.GET, "/api/auth/me").access(USER_WITH_TEMPORARY_PASSWORD)
                .requestMatchers(HttpMethod.POST, "/api/auth/password").access(USER_WITH_TEMPORARY_PASSWORD)
                .anyRequest().access(USER))
            .oauth2ResourceServer(o -> o.jwt(Customizer.withDefaults()));
        return http.build();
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

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}

package kz.damdi.restaurant.api;

import static org.assertj.core.api.Assertions.assertThat;
import static org.springframework.security.test.web.servlet.request.SecurityMockMvcRequestPostProcessors.jwt;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.request;

import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import kz.damdi.restaurant.config.SecurityConfig;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.security.core.GrantedAuthority;
import org.springframework.security.core.authority.SimpleGrantedAuthority;
import org.springframework.test.web.servlet.MockMvc;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;
import org.springframework.test.web.servlet.request.RequestPostProcessor;

/**
 * Table-driven role checks: one row per endpoint, one letter per caller.
 * <pre>
 *   columns:  ANONYMOUS CUSTOMER RESTAURANT_STAFF RESTAURANT_OWNER COURIER ADMIN SERVICE TEMP_PASSWORD
 *   letters:  U = 401 (must log in), F = 403 (wrong role), A = allowed past security
 * </pre>
 * TEMP_PASSWORD is a token issued for an admin-set temporary password. The letter is checked for
 * EVERY role that is allowed on the row (that role + temporary password), so a refusal can only
 * come from the temporary-password rule. Such a token may only use public endpoints, read
 * /api/auth/me and set a new password.
 * "Allowed" means any status except 401/403: the business services are mocked, so the
 * answer after security does not matter here. Ownership ("restaurant A vs B") is tested in
 * the service tests and, end to end, in e2e/tests/authz.spec.ts.
 * (Each service has its own copy of this small helper: services share no code.)
 */
final class RoleMatrix {

    static final String[] CALLERS = {
        "ANONYMOUS", "CUSTOMER", "RESTAURANT_STAFF", "RESTAURANT_OWNER", "COURIER", "ADMIN", "SERVICE",
        "TEMP_PASSWORD"};
    static final UUID RESTAURANT = UUID.fromString("11111111-0000-4000-8000-000000000001");
    static final UUID COURIER = UUID.fromString("44444444-0000-4000-8000-000000000001");

    record Row(HttpMethod method, String path, String body, String expected) {
        @Override
        public String toString() {
            return method + " " + path;
        }
    }

    static Row row(String method, String path, String body, String expected) {
        return new Row(HttpMethod.valueOf(method), path, body, expected);
    }

    static Row row(String method, String path, String expected) {
        return row(method, path, null, expected);
    }

    /** Calls the endpoint as every caller and reports all mismatches at once. */
    static void check(MockMvc mvc, Row row) throws Exception {
        String[] expected = row.expected().trim().split("\\s+");
        assertThat(expected).as("expected letters for " + row).hasSize(CALLERS.length);
        List<String> wrong = new ArrayList<>();
        for (int i = 0; i < CALLERS.length; i++) {
            if (CALLERS[i].equals("TEMP_PASSWORD")) {
                for (int r = 1; r <= 5; r++) {          // the five user roles
                    if (expected[r].equals("A")) {
                        compare(mvc, row, CALLERS[r] + "+TEMP_PASSWORD", asTemporary(CALLERS[r]), expected[i], wrong);
                    }
                }
            } else {
                compare(mvc, row, CALLERS[i], CALLERS[i].equals("ANONYMOUS") ? null : as(CALLERS[i]), expected[i], wrong);
            }
        }
        assertThat(wrong).as(row.toString()).isEmpty();
    }

    private static void compare(MockMvc mvc, Row row, String caller, RequestPostProcessor token, String expected,
                                List<String> wrong) throws Exception {
        MockHttpServletRequestBuilder req = request(row.method(), row.path());
        if (row.body() != null) {
            req.contentType(MediaType.APPLICATION_JSON).content(row.body());
        }
        if (token != null) {
            req.with(token);
        }
        int status = mvc.perform(req).andReturn().getResponse().getStatus();
        String got = status == 401 ? "U" : status == 403 ? "F" : "A";
        if (!got.equals(expected)) {
            wrong.add(caller + ": expected " + expected + ", got HTTP " + status);
        }
    }

    /** A token like the real ones: subject + role, plus restaurantId / courierId where the role has one. */
    static RequestPostProcessor as(String role) {
        return token(role, false);
    }

    /** The same role, but the token was issued for a temporary password (pwdChange claim). */
    static RequestPostProcessor asTemporary(String role) {
        return token(role, true);
    }

    private static RequestPostProcessor token(String role, boolean temporaryPassword) {
        List<GrantedAuthority> authorities = new ArrayList<>(List.of(new SimpleGrantedAuthority("ROLE_" + role)));
        if (temporaryPassword) {   // what SecurityConfig's converter adds for such a token
            authorities.add(new SimpleGrantedAuthority(SecurityConfig.PASSWORD_CHANGE_REQUIRED));
        }
        return jwt().jwt(j -> {
            if (temporaryPassword) {
                j.claim("pwdChange", true);
            }
            j.subject(role.equals("SERVICE") ? "order-service" : UUID.randomUUID().toString()).claim("role", role);
            if (role.startsWith("RESTAURANT_")) {
                j.claim("restaurantId", RESTAURANT.toString());
            }
            if (role.equals("COURIER")) {
                j.claim("courierId", COURIER.toString());
            }
        }).authorities(authorities);
    }

    private RoleMatrix() {
    }
}

package kz.damdi.courier.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.UUID;
import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.domain.Assignment;
import kz.damdi.courier.domain.Roles;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;

/**
 * Who may watch a delivery (tracking + photos; everyone else gets 404): tenant A vs B for
 * every role. The delivery belongs to customer A, restaurant A and courier A.
 */
class DeliveryAccessTest {

    static final UUID CUSTOMER_A = UUID.randomUUID();
    static final UUID RESTAURANT_A = UUID.randomUUID();
    static final UUID COURIER_A = UUID.randomUUID();
    static final Assignment DELIVERY = new Assignment(UUID.randomUUID(), COURIER_A, CUSTOMER_A, RESTAURANT_A,
        51.16, 71.42, 51.12, 71.44, Instant.parse("2026-01-01T10:00:00Z"));

    @ParameterizedTest(name = "{0} {1}")
    @CsvSource(delimiter = '|', textBlock = """
        # role            | which | may watch
        CUSTOMER          | A     | true
        CUSTOMER          | B     | false
        RESTAURANT_STAFF  | A     | true
        RESTAURANT_STAFF  | B     | false
        RESTAURANT_OWNER  | A     | true
        RESTAURANT_OWNER  | B     | false
        COURIER           | A     | true
        COURIER           | B     | false
        COURIER           | none  | false
        ADMIN             | -     | true
        SERVICE           | -     | true
        """)
    void whoMayWatchADelivery(String role, String which, boolean expected) {
        boolean a = which.equals("A");
        UUID other = which.equals("none") ? null : UUID.randomUUID();
        CurrentUser user = new CurrentUser(
            role.equals(Roles.CUSTOMER) && a ? CUSTOMER_A.toString() : UUID.randomUUID().toString(),
            role,
            role.startsWith("RESTAURANT_") ? (a ? RESTAURANT_A : other) : null,
            role.equals(Roles.COURIER) ? (a ? COURIER_A : other) : null);
        assertThat(DeliveryAccess.canWatch(user, DELIVERY)).isEqualTo(expected);
    }
}

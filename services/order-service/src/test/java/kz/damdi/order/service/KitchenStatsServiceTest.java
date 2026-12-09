package kz.damdi.order.service;

import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.config.DamdiProperties;
import kz.damdi.order.domain.Roles;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;

/** The role check in the controller lets all staff and owners in; the restaurant check is here. */
class KitchenStatsServiceTest {

    @Test
    void staffAndOwnersOfAnotherRestaurantAreRefusedBeforeAnyQuery() {
        JdbcClient jdbc = mock(JdbcClient.class);
        DamdiProperties props = mock(DamdiProperties.class);
        when(props.analytics()).thenReturn(new DamdiProperties.Analytics("Asia/Almaty"));
        KitchenStatsService service = new KitchenStatsService(jdbc, props, Clock.systemUTC());
        UUID mine = UUID.randomUUID();
        UUID other = UUID.randomUUID();

        for (String role : new String[] {Roles.RESTAURANT_STAFF, Roles.RESTAURANT_OWNER}) {
            CurrentUser user = new CurrentUser(UUID.randomUUID().toString(), role, mine, null);
            assertThatThrownBy(() -> service.today(other, user))
                .isInstanceOf(ApiException.class).hasMessageContaining("own restaurant");
        }
        verifyNoInteractions(jdbc);
    }
}

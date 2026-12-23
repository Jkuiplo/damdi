package kz.damdi.courier.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.courier.api.dto.SyncCourierRequest;
import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.domain.Courier;
import kz.damdi.courier.repository.CourierLocationRepository;
import kz.damdi.courier.repository.CourierRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** PATCH /internal/couriers/by-user/{userId}: order-service keeps our copy in step with the login. */
class CourierSyncTest {

    static final Instant NOW = Instant.parse("2026-01-01T10:00:00Z");
    CourierRepository couriers = mock(CourierRepository.class);
    CourierService service = new CourierService(couriers, mock(CourierLocationRepository.class),
        Clock.fixed(NOW, ZoneOffset.UTC));
    UUID userId = UUID.randomUUID();
    Courier courier = new Courier(userId, "Timur", "+77010000005", "BICYCLE", NOW);

    @BeforeEach
    void setUp() {
        courier.setAvailable(true);
        when(couriers.findByUserId(userId)).thenReturn(Optional.of(courier));
    }

    @Test
    void copiesNameAndPhoneAndLeavesNullFieldsAlone() {
        service.syncFromUser(userId, new SyncCourierRequest("Timur K", null, null));
        assertThat(courier.getName()).isEqualTo("Timur K");
        assertThat(courier.getPhone()).isEqualTo("+77010000005");
        assertThat(courier.isActive()).isTrue();
    }

    @Test
    void emptyPhoneRemovesIt() {
        service.syncFromUser(userId, new SyncCourierRequest(null, "", null));
        assertThat(courier.getPhone()).isNull();
    }

    @Test
    void blockedUserGoesInactiveAndOffline() {
        service.syncFromUser(userId, new SyncCourierRequest(null, null, false));
        assertThat(courier.isActive()).isFalse();
        assertThat(courier.isAvailable()).isFalse();
        assertThat(courier.canTakeOrders()).isFalse();
    }

    @Test
    void unblockedUserIsActiveButStaysOfflineUntilTheyGoOnline() {
        service.syncFromUser(userId, new SyncCourierRequest(null, null, false));
        service.syncFromUser(userId, new SyncCourierRequest(null, null, true));
        assertThat(courier.isActive()).isTrue();
        assertThat(courier.isAvailable()).isFalse();
    }

    @Test
    void onlyActiveOwnerCanChangeVehicleWithoutChangingAvailability() {
        when(couriers.findById(courier.getId())).thenReturn(Optional.of(courier));
        var me = new CurrentUser(userId.toString(), "COURIER", null, courier.getId());
        var other = new CurrentUser(UUID.randomUUID().toString(), "COURIER", null, courier.getId());
        assertThat(service.setVehicle(me, "FOOT").vehicle()).isEqualTo("FOOT");
        assertThat(courier.isAvailable()).isTrue();
        assertThatThrownBy(() -> service.setVehicle(other, "CAR")).hasMessageContaining("403");
        courier.setActive(false);
        assertThatThrownBy(() -> service.setVehicle(me, "CAR")).hasMessageContaining("403");
        assertThat(courier.getVehicle()).isEqualTo("FOOT");
    }

    @Test
    void unknownUserIs404() {
        assertThatThrownBy(() -> service.syncFromUser(UUID.randomUUID(), new SyncCourierRequest("x", null, null)))
            .hasMessageContaining("not found");
    }
}

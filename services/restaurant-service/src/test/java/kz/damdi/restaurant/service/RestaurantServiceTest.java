package kz.damdi.restaurant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.restaurant.api.ApiException;
import kz.damdi.restaurant.api.dto.OpeningHoursDto;
import kz.damdi.restaurant.api.dto.RestaurantRequest;
import kz.damdi.restaurant.audit.AuditAction;
import kz.damdi.restaurant.audit.AuditService;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.config.Roles;
import kz.damdi.restaurant.domain.Restaurant;
import kz.damdi.restaurant.repository.RestaurantRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

class RestaurantServiceTest {

    private final RestaurantRepository repo = mock(RestaurantRepository.class);
    private final AuditService audit = mock(AuditService.class);
    private final RestaurantService service = new RestaurantService(repo, audit,
        Clock.fixed(Instant.parse("2026-12-08T10:00:00Z"), ZoneOffset.UTC));

    private Restaurant r;
    private CurrentUser owner;

    @BeforeEach
    void setUp() {
        r = new Restaurant("Tandyr", "Central Asian", "Kenesary 40", 51.1, 71.4);
        r.setDescription("Samsa");
        r.setPhone("+77010000000");
        when(repo.findById(r.getId())).thenReturn(Optional.of(r));
        owner = new CurrentUser(UUID.randomUUID(), Roles.RESTAURANT_OWNER, r.getId());
    }

    private static RestaurantRequest request(String name, String description, String phone) {
        return new RestaurantRequest(name, description, "Central Asian", "Kenesary 40", 51.1, 71.4, null, null, phone);
    }

    @Test
    void escapeLikeTreatsWildcardsLiterally() {
        assertThat(RestaurantService.escapeLike("  Plov ")).isEqualTo("plov");
        assertThat(RestaurantService.escapeLike("50%_off!")).isEqualTo("50!%!_off!!");
    }

    @Test
    void missingOptionalFieldsAreKeptAndEmptyOnesCleared() {
        service.update(r.getId(), request("Tandyr", null, null), owner);       // an old client: no phone field
        assertThat(r.getDescription()).isEqualTo("Samsa");
        assertThat(r.getPhone()).isEqualTo("+77010000000");
        verify(audit, never()).record(any(), any(), any(), any(), any(), any());   // nothing changed

        service.update(r.getId(), request("Tandyr & Co", "", null), owner);
        assertThat(r.getName()).isEqualTo("Tandyr & Co");
        assertThat(r.getDescription()).isNull();
        verify(audit).record(owner, AuditAction.RESTAURANT_UPDATED, AuditService.RESTAURANT, r.getId(), r.getId(),
            Map.of("fields", List.of("name", "description")));
    }

    @Test
    void ownerOfAnotherRestaurantCannotEditPauseOrSetHours() {
        CurrentUser other = new CurrentUser(UUID.randomUUID(), Roles.RESTAURANT_OWNER, UUID.randomUUID());
        assertThatThrownBy(() -> service.update(r.getId(), request("X", null, null), other)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.setAcceptingOrders(r.getId(), false, other)).isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> service.setOpeningHours(r.getId(), List.of(), other)).isInstanceOf(ApiException.class);
        assertThat(r.getName()).isEqualTo("Tandyr");
        assertThat(r.isAcceptingOrders()).isTrue();
    }

    @Test
    void pauseAndResumeAreAuditedOnlyWhenTheyChangeSomething() {
        service.setAcceptingOrders(r.getId(), false, owner);
        service.setAcceptingOrders(r.getId(), false, owner);   // already paused: no second entry
        assertThat(r.isAcceptingOrders()).isFalse();
        verify(audit).record(owner, AuditAction.RESTAURANT_PAUSED, AuditService.RESTAURANT, r.getId(), r.getId(), Map.of());
        service.setAcceptingOrders(r.getId(), true, owner);
        verify(audit).record(owner, AuditAction.RESTAURANT_RESUMED, AuditService.RESTAURANT, r.getId(), r.getId(), Map.of());
    }

    @Test
    void openingHoursReplaceTheWeekAndAreAuditedBeforeAndAfter() {
        service.setOpeningHours(r.getId(), List.of(new OpeningHoursDto(1, "10:00", "22:00"),
            new OpeningHoursDto(5, "18:00", "02:00")), owner);
        assertThat(r.getOpeningHours()).hasSize(2);
        verify(audit).record(eq(owner), eq(AuditAction.OPENING_HOURS_CHANGED), eq(AuditService.RESTAURANT),
            eq(r.getId()), eq(r.getId()),
            eq(Map.of("from", "always open", "to", "Mon 10:00-22:00, Fri 18:00-02:00")));

        assertThatThrownBy(() -> service.setOpeningHours(r.getId(),
            List.of(new OpeningHoursDto(1, "10:00", "12:00"), new OpeningHoursDto(1, "14:00", "18:00")), owner))
            .hasMessageContaining("only once");
    }
}

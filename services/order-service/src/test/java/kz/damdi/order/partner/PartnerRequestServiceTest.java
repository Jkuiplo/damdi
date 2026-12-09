package kz.damdi.order.partner;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyMap;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.audit.AuditAction;
import kz.damdi.order.audit.AuditService;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.config.DamdiProperties;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.domain.TransitionDeniedException;
import kz.damdi.order.repository.UserRepository;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpServletRequest;

class PartnerRequestServiceTest {

    static final Instant NOW = Instant.parse("2026-12-10T08:00:00Z");
    static final Validator VALIDATOR = Validation.buildDefaultValidatorFactory().getValidator();

    PartnerRequestRepository requests = mock(PartnerRequestRepository.class);
    AuditService audit = mock(AuditService.class);
    PartnerRequestService service;
    CurrentUser admin = new CurrentUser(UUID.randomUUID().toString(), Roles.ADMIN, null, null);

    @BeforeEach
    void setUp() {
        DamdiProperties props = mock(DamdiProperties.class);
        when(props.jwt()).thenReturn(new DamdiProperties.Jwt("test-secret-test-secret-test-secret-1234", "damdi",
            null, null));
        when(requests.save(any())).thenAnswer(inv -> inv.getArgument(0));
        service = new PartnerRequestService(requests, mock(UserRepository.class), audit, props,
            Clock.fixed(NOW, ZoneOffset.UTC), 5);
    }

    @Test
    void aValidRequestIsStoredAsNewWithTheIpOnlyAsAKeyedHash() {
        service.submit(form("+7 701 555 0101", null), "203.0.113.7");

        var saved = org.mockito.ArgumentCaptor.forClass(PartnerRequest.class);
        verify(requests).save(saved.capture());
        assertThat(saved.getValue().getStatus()).isEqualTo(PartnerRequestStatus.NEW);
        assertThat(saved.getValue().getContact()).isEqualTo("+7 701 555 0101");
        String hash = service.hashIp("203.0.113.7");
        assertThat(hash).hasSize(64).doesNotContain("203.0.113.7").isEqualTo(service.hashIp("203.0.113.7"));
        verify(requests).countByIpHashAndCreatedAtAfter(eq(hash), any());
    }

    @Test
    void theHoneypotStoresNothingAndLooksLikeSuccess() {
        service.submit(form("+77015550101", "http://spam.example"), "203.0.113.7");
        verify(requests, never()).save(any());
        verify(requests, never()).countByIpHashAndCreatedAtAfter(anyString(), any());
    }

    @Test
    void theSixthRequestFromOneIpWithinAnHourIsRefused() {
        when(requests.countByIpHashAndCreatedAtAfter(anyString(), eq(NOW.minusSeconds(3600))))
            .thenReturn(5L);
        assertThatThrownBy(() -> service.submit(form("+77015550101", null), "203.0.113.7"))
            .isInstanceOf(ApiException.class).hasMessageContaining("Too many");
        verify(requests, never()).save(any());
    }

    @Test
    void contactMustBeAPhoneOrAnEmail() {
        assertThat(VALIDATOR.validate(form("+7 (701) 555-01-01", null))).isEmpty();
        assertThat(VALIDATOR.validate(form("chef@baursak.kz", null))).isEmpty();
        assertThat(VALIDATOR.validate(form("call me maybe", null))).isNotEmpty();
        assertThat(VALIDATOR.validate(form("123", null))).isNotEmpty();
        assertThat(VALIDATOR.validate(new PartnerRequestForm("A", "B", "x@y.kz", null, null)))
            .hasSize(2);   // names too short
        assertThat(VALIDATOR.validate(new PartnerRequestForm("Ai", "Baursak", "x@y.kz", "m".repeat(1001), null)))
            .hasSize(1);
    }

    @Test
    void createdNeedsTheRestaurantIsAuditedAndIsFinal() {
        PartnerRequest r = stored();
        UUID restaurant = UUID.randomUUID();

        assertThatThrownBy(() -> service.update(r.getId(), new PartnerRequestUpdate(PartnerRequestStatus.CREATED,
            null, null), admin)).hasMessageContaining("restaurantId is needed");
        assertThatThrownBy(() -> service.update(r.getId(), new PartnerRequestUpdate(PartnerRequestStatus.CONTACTED,
            null, restaurant), admin)).hasMessageContaining("only for status CREATED");

        var dto = service.update(r.getId(), new PartnerRequestUpdate(PartnerRequestStatus.CREATED, null, restaurant),
            admin);
        assertThat(dto.status()).isEqualTo(PartnerRequestStatus.CREATED);
        assertThat(dto.restaurantId()).isEqualTo(restaurant);
        verify(audit).record(eq(admin), eq(AuditAction.PARTNER_REQUEST_STATUS_CHANGED), eq(AuditService.PARTNER_REQUEST),
            eq(r.getId()), eq(Map.of("from", "NEW", "to", "CREATED", "restaurantId", restaurant.toString())));

        assertThatThrownBy(() -> service.update(r.getId(), new PartnerRequestUpdate(PartnerRequestStatus.NEW, null,
            null), admin)).isInstanceOf(TransitionDeniedException.class);
    }

    @Test
    void notesCanChangeWithoutStatusAndAreNotAudited() {
        PartnerRequest r = stored();
        var dto = service.update(r.getId(), new PartnerRequestUpdate(null, "  Call after 6 pm  ", null), admin);
        assertThat(dto.note()).isEqualTo("Call after 6 pm");
        assertThat(dto.status()).isEqualTo(PartnerRequestStatus.NEW);
        verify(audit, never()).record(any(), any(), any(), any(), anyMap());
    }

    @Test
    void theClientIpIsTheEntryOurGatewayAdded() {
        var http = new MockHttpServletRequest();
        http.setRemoteAddr("10.0.0.5");
        assertThat(PartnerRequestController.clientIp(http)).isEqualTo("10.0.0.5");
        http.addHeader("X-Forwarded-For", "1.2.3.4, 198.51.100.9");   // first one made up by the client
        assertThat(PartnerRequestController.clientIp(http)).isEqualTo("198.51.100.9");
    }

    private PartnerRequest stored() {
        PartnerRequest r = new PartnerRequest("Aigerim", "Baursak House", "+77015550101", null, "h", NOW);
        when(requests.findById(r.getId())).thenReturn(Optional.of(r));
        return r;
    }

    private static PartnerRequestForm form(String contact, String website) {
        return new PartnerRequestForm("Aigerim", "Baursak House", contact, "Bakery near Khan Shatyr", website);
    }
}

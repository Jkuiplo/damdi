package kz.damdi.order.audit;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;

import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.config.DamdiProperties;
import kz.damdi.order.repository.UserRepository;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;

class AuditServiceTest {

    static final Instant NOW = Instant.parse("2026-01-01T10:00:00Z");
    AuditRepository entries = mock(AuditRepository.class);
    AuditService service = new AuditService(entries, mock(UserRepository.class), Clock.fixed(NOW, ZoneOffset.UTC),
        new DamdiProperties(null, null, null, new DamdiProperties.Analytics("Asia/Almaty"), null));

    AuditEntry saved() {
        ArgumentCaptor<AuditEntry> c = ArgumentCaptor.forClass(AuditEntry.class);
        verify(entries).save(c.capture());
        return c.getValue();
    }

    @Test
    void recordsWhoWhatWhenAndDetailsAsJson() {
        UUID admin = UUID.randomUUID();
        UUID target = UUID.randomUUID();
        service.record(new CurrentUser(admin.toString(), "ADMIN", null, null), AuditAction.USER_UPDATED,
            AuditService.USER, target, Map.of("fields", List.of("phone")));
        AuditEntry e = saved();
        assertThat(e.getAt()).isEqualTo(NOW);
        assertThat(e.getActorId()).isEqualTo(admin);
        assertThat(e.getActorRole()).isEqualTo("ADMIN");
        assertThat(e.getAction()).isEqualTo(AuditAction.USER_UPDATED);
        assertThat(e.getTargetType()).isEqualTo("USER");
        assertThat(e.getTargetId()).isEqualTo(target);
        assertThat(e.getDetails()).isEqualTo("{\"fields\":[\"phone\"]}");
    }

    @Test
    void theSystemIsAnActorToo() {
        service.record(null, AuditAction.ACCOUNT_LOCKED, AuditService.USER, UUID.randomUUID(), null);
        AuditEntry e = saved();
        assertThat(e.getActorId()).isNull();
        assertThat(e.getActorRole()).isEqualTo("SYSTEM");
        assertThat(e.getDetails()).isEqualTo("{}");
    }
}

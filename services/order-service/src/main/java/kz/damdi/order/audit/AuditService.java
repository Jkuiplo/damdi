package kz.damdi.order.audit;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import kz.damdi.order.api.dto.PageDto;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.config.DamdiProperties;
import kz.damdi.order.domain.User;
import kz.damdi.order.repository.UserRepository;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * Writes and reads the audit log. record() joins the caller's transaction (MANDATORY), so an
 * entry exists exactly when the change it describes was committed.
 */
@Service
public class AuditService {

    public static final String USER = "USER";
    public static final String ORDER = "ORDER";
    public static final String PARTNER_REQUEST = "PARTNER_REQUEST";

    private final AuditRepository entries;
    private final UserRepository users;
    private final Clock clock;
    private final ZoneId zone;

    public AuditService(AuditRepository entries, UserRepository users, Clock clock, DamdiProperties props) {
        this.entries = entries;
        this.users = users;
        this.clock = clock;
        this.zone = ZoneId.of(props.analytics().timezone());
    }

    /**
     * @param actor   who did it; null = the system
     * @param details ids, field names, statuses, reasons. Never names, emails, phones or addresses.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public void record(CurrentUser actor, AuditAction action, String targetType, UUID targetId,
                       Map<String, ?> details) {
        entries.save(new AuditEntry(clock.instant(),
            actor == null ? null : actor.userId(),
            actor == null ? AuditEntry.SYSTEM : actor.role(),
            action, targetType, targetId,
            JsonMapper.shared().writeValueAsString(details == null ? Map.of() : details)));
    }

    /** Admin view, newest first. Every filter is optional; from/to are days in the platform's time zone. */
    @Transactional(readOnly = true)
    public PageDto<AuditDto> search(UUID actorId, AuditAction action, String targetType, UUID targetId,
                                    LocalDate from, LocalDate to, int page, int size) {
        List<Specification<AuditEntry>> filters = new ArrayList<>();
        if (actorId != null) {
            filters.add((e, q, cb) -> cb.equal(e.get("actorId"), actorId));
        }
        if (action != null) {
            filters.add((e, q, cb) -> cb.equal(e.get("action"), action));
        }
        if (targetType != null && !targetType.isBlank()) {
            filters.add((e, q, cb) -> cb.equal(e.get("targetType"), targetType));
        }
        if (targetId != null) {
            filters.add((e, q, cb) -> cb.equal(e.get("targetId"), targetId));
        }
        if (from != null) {
            Instant start = from.atStartOfDay(zone).toInstant();
            filters.add((e, q, cb) -> cb.greaterThanOrEqualTo(e.get("at"), start));
        }
        if (to != null) {
            Instant end = to.plusDays(1).atStartOfDay(zone).toInstant();
            filters.add((e, q, cb) -> cb.lessThan(e.get("at"), end));
        }
        Page<AuditEntry> result = entries.findAll(Specification.allOf(filters),
            PageRequest.of(page, Math.min(size, 100), Sort.by(Sort.Direction.DESC, "at")));

        // Names are looked up now for display; the log itself stores only ids.
        List<UUID> userIds = result.stream()
            .flatMap(e -> Stream.of(e.getActorId(), USER.equals(e.getTargetType()) ? e.getTargetId() : null))
            .filter(Objects::nonNull).distinct().toList();
        Map<UUID, String> names = users.findAllById(userIds).stream()
            .collect(Collectors.toMap(User::getId, User::getFullName, (a, b) -> a, LinkedHashMap::new));
        Function<AuditEntry, AuditDto> toDto = e -> new AuditDto(e.getId(), e.getAt(), e.getActorId(),
            names.get(e.getActorId()), e.getActorRole(), e.getAction(), e.getTargetType(), e.getTargetId(),
            USER.equals(e.getTargetType()) ? names.get(e.getTargetId()) : null,
            JsonMapper.shared().readValue(e.getDetails(), Map.class));
        return PageDto.from(result, toDto);
    }
}

package kz.damdi.restaurant.audit;

import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Collectors;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.domain.Restaurant;
import kz.damdi.restaurant.repository.RestaurantRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.data.jpa.domain.Specification;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import tools.jackson.databind.json.JsonMapper;

/**
 * Writes and reads restaurant-service's audit log. Same rules as order-service's:
 * record() joins the caller's transaction (MANDATORY), so an entry exists exactly when the
 * change it describes was committed; details hold ids, field names, item names and prices,
 * never personal data.
 */
@Service
public class AuditService {

    public static final String RESTAURANT = "RESTAURANT";
    public static final String CATEGORY = "CATEGORY";
    public static final String MENU_ITEM = "MENU_ITEM";

    private final AuditRepository entries;
    private final RestaurantRepository restaurants;
    private final Clock clock;
    private final ZoneId zone;

    public AuditService(AuditRepository entries, RestaurantRepository restaurants, Clock clock,
                        @Value("${damdi.timezone}") String zone) {
        this.entries = entries;
        this.restaurants = restaurants;
        this.clock = clock;
        this.zone = ZoneId.of(zone);
    }

    @Transactional(propagation = Propagation.MANDATORY)
    public void record(CurrentUser actor, AuditAction action, String targetType, UUID targetId, UUID restaurantId,
                       Map<String, ?> details) {
        entries.save(new AuditEntry(clock.instant(),
            actor == null ? null : actor.userId(),
            actor == null ? AuditEntry.SYSTEM : actor.role(),
            action, targetType, targetId, restaurantId,
            JsonMapper.shared().writeValueAsString(details == null ? Map.of() : details)));
    }

    /** Admin view, newest first. Every filter is optional; from/to are days in the platform's time zone. */
    @Transactional(readOnly = true)
    public PageDto<AuditDto> search(UUID actorId, AuditAction action, String targetType, UUID targetId,
                                    UUID restaurantId, LocalDate from, LocalDate to, int page, int size) {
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
        if (restaurantId != null) {
            filters.add((e, q, cb) -> cb.equal(e.get("restaurantId"), restaurantId));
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

        List<UUID> restaurantIds = result.stream().map(AuditEntry::getRestaurantId)
            .filter(Objects::nonNull).distinct().toList();
        Map<UUID, String> names = restaurants.findAllById(restaurantIds).stream()
            .collect(Collectors.toMap(Restaurant::getId, Restaurant::getName));
        return PageDto.from(result, e -> {
            @SuppressWarnings("unchecked")
            Map<String, Object> details = JsonMapper.shared().readValue(e.getDetails(), Map.class);
            String targetName = RESTAURANT.equals(e.getTargetType())
                ? names.get(e.getTargetId())
                : (String) details.get("name");      // items and categories carry their name
            return new AuditDto(e.getId(), e.getAt(), e.getActorId(), e.getActorRole(), e.getAction(),
                e.getTargetType(), e.getTargetId(), targetName, e.getRestaurantId(),
                names.get(e.getRestaurantId()), details);
        });
    }
}

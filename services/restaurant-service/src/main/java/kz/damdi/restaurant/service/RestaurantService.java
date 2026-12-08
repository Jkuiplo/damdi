package kz.damdi.restaurant.service;

import java.time.Clock;
import java.time.DayOfWeek;
import java.time.format.TextStyle;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import kz.damdi.restaurant.api.ApiException;
import kz.damdi.restaurant.api.dto.OpeningHoursDto;
import kz.damdi.restaurant.api.dto.RestaurantRequest;
import kz.damdi.restaurant.audit.AuditAction;
import kz.damdi.restaurant.audit.AuditService;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.domain.OpeningHours;
import kz.damdi.restaurant.domain.Restaurant;
import kz.damdi.restaurant.repository.RestaurantRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Restaurants: details, admin on/off, the owner's pause, opening hours. Every change is audited. */
@Service
public class RestaurantService {

    private final RestaurantRepository restaurants;
    private final AuditService audit;
    private final Clock clock;

    public RestaurantService(RestaurantRepository restaurants, AuditService audit, Clock clock) {
        this.restaurants = restaurants;
        this.audit = audit;
        this.clock = clock;
    }

    @Transactional(readOnly = true)
    public List<Restaurant> search(String q, String cuisine, boolean includeInactive) {
        String text = isBlank(q) ? "%" : "%" + escapeLike(q) + "%";       // contains
        String cuisinePattern = isBlank(cuisine) ? "%" : escapeLike(cuisine); // exact match
        return restaurants.search(text, cuisinePattern, includeInactive);
    }

    /** Public lookup: inactive restaurants are hidden from everyone but admin and their own team. */
    @Transactional(readOnly = true)
    public Restaurant getVisible(UUID id, CurrentUser userOrNull) {
        Restaurant r = get(id);
        boolean insider = userOrNull != null && (userOrNull.isAdmin() || userOrNull.worksAt(id));
        if (!r.isActive() && !insider) {
            throw ApiException.notFound("Restaurant");
        }
        return r;
    }

    @Transactional(readOnly = true)
    public Restaurant get(UUID id) {
        return restaurants.findById(id).orElseThrow(() -> ApiException.notFound("Restaurant"));
    }

    @Transactional
    public Restaurant create(RestaurantRequest req, CurrentUser admin) {
        Restaurant r = new Restaurant(req.name().trim(), req.cuisine().trim(), req.address().trim(), req.lat(), req.lng());
        r.setDescription(blankToNull(req.description()));
        r.setImageUrl(blankToNull(req.imageUrl()));
        r.setPhone(blankToNull(req.phone()));
        if (req.avgPrepMinutes() != null) {
            r.setAvgPrepMinutes(req.avgPrepMinutes());
        }
        restaurants.save(r);
        audit.record(admin, AuditAction.RESTAURANT_CREATED, AuditService.RESTAURANT, r.getId(), r.getId(), Map.of());
        return r;
    }

    /**
     * Details. Optional fields: missing = keep, "" = clear (see RestaurantRequest).
     * Audit: the names of the fields that really changed; nothing if none did.
     */
    @Transactional
    public Restaurant update(UUID id, RestaurantRequest req, CurrentUser user) {
        Restaurant r = get(id);
        requireManage(user, id);
        List<String> changed = new ArrayList<>();
        if (!req.name().trim().equals(r.getName())) {
            r.setName(req.name().trim());
            changed.add("name");
        }
        if (!req.cuisine().trim().equals(r.getCuisine())) {
            r.setCuisine(req.cuisine().trim());
            changed.add("cuisine");
        }
        if (!req.address().trim().equals(r.getAddress()) || req.lat() != r.getLat() || req.lng() != r.getLng()) {
            r.setAddress(req.address().trim());
            r.setLat(req.lat());
            r.setLng(req.lng());
            changed.add("address");
        }
        if (req.description() != null && !Objects.equals(blankToNull(req.description()), r.getDescription())) {
            r.setDescription(blankToNull(req.description()));
            changed.add("description");
        }
        if (req.imageUrl() != null && !Objects.equals(blankToNull(req.imageUrl()), r.getImageUrl())) {
            r.setImageUrl(blankToNull(req.imageUrl()));
            changed.add("imageUrl");
        }
        if (req.phone() != null && !Objects.equals(blankToNull(req.phone()), r.getPhone())) {
            r.setPhone(blankToNull(req.phone()));
            changed.add("phone");
        }
        if (req.avgPrepMinutes() != null && req.avgPrepMinutes() != r.getAvgPrepMinutes()) {
            r.setAvgPrepMinutes(req.avgPrepMinutes());
            changed.add("avgPrepMinutes");
        }
        if (!changed.isEmpty()) {
            r.touch(clock.instant());
            audit.record(user, AuditAction.RESTAURANT_UPDATED, AuditService.RESTAURANT, id, id,
                Map.of("fields", changed));
        }
        return r; // changes are flushed when the transaction commits
    }

    /** Admin: put a restaurant on the platform or take it off (hidden from customers). */
    @Transactional
    public Restaurant setActive(UUID id, boolean active, CurrentUser admin) {
        Restaurant r = get(id);
        if (r.isActive() != active) {
            r.setActive(active);
            r.touch(clock.instant());
            audit.record(admin, active ? AuditAction.RESTAURANT_ACTIVATED : AuditAction.RESTAURANT_DEACTIVATED,
                AuditService.RESTAURANT, id, id, Map.of());
        }
        return r;
    }

    /** Owner or admin: pause ("closed right now") or resume. Customers still see the restaurant. */
    @Transactional
    public Restaurant setAcceptingOrders(UUID id, boolean accepting, CurrentUser user) {
        Restaurant r = get(id);
        requireManage(user, id);
        if (r.isAcceptingOrders() != accepting) {
            r.setAcceptingOrders(accepting);
            r.touch(clock.instant());
            audit.record(user, accepting ? AuditAction.RESTAURANT_RESUMED : AuditAction.RESTAURANT_PAUSED,
                AuditService.RESTAURANT, id, id, Map.of());
        }
        return r;
    }

    /** Owner or admin: the whole week at once. A day twice is a mistake, not "two shifts". */
    @Transactional
    public Restaurant setOpeningHours(UUID id, List<OpeningHoursDto> days, CurrentUser user) {
        Restaurant r = get(id);
        requireManage(user, id);
        if (new HashSet<>(days.stream().map(OpeningHoursDto::day).toList()).size() != days.size()) {
            throw ApiException.badRequest("Each day can appear only once");
        }
        List<OpeningHoursDto> before = r.getOpeningHours().stream().map(OpeningHoursDto::from).toList();
        List<OpeningHours> week = days.stream().map(OpeningHoursDto::toDomain).toList();
        r.replaceOpeningHours(week);
        List<OpeningHoursDto> after = r.getOpeningHours().stream().map(OpeningHoursDto::from).toList();
        if (!before.equals(after)) {
            r.touch(clock.instant());
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("from", describe(before));
            details.put("to", describe(after));
            audit.record(user, AuditAction.OPENING_HOURS_CHANGED, AuditService.RESTAURANT, id, id, details);
        }
        return r;
    }

    /** "Mon 10:00-22:00, Tue 10:00-22:00", or "always open": short enough for the audit page. */
    static String describe(List<OpeningHoursDto> week) {
        if (week.isEmpty()) {
            return "always open";
        }
        List<String> parts = new ArrayList<>();
        for (OpeningHoursDto d : week) {
            String day = DayOfWeek.of(d.day()).getDisplayName(TextStyle.SHORT, Locale.ENGLISH);
            parts.add(day + " " + d.opens() + "-" + d.closes());
        }
        return String.join(", ", parts);
    }

    private static void requireManage(CurrentUser user, UUID restaurantId) {
        if (!RestaurantAccess.canManage(user, restaurantId)) {
            throw ApiException.forbidden("You can only edit your own restaurant");
        }
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    private static String blankToNull(String s) {
        return isBlank(s) ? null : s.trim();
    }

    /** Lower-cases user input and escapes LIKE wildcards so "50%" is searched literally. */
    static String escapeLike(String s) {
        return s.trim().toLowerCase()
            .replace("!", "!!")
            .replace("%", "!%")
            .replace("_", "!_");
    }
}

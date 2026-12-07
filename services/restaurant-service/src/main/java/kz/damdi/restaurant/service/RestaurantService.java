package kz.damdi.restaurant.service;

import java.util.List;
import java.util.UUID;
import kz.damdi.restaurant.api.ApiException;
import kz.damdi.restaurant.api.dto.RestaurantRequest;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.domain.Restaurant;
import kz.damdi.restaurant.repository.RestaurantRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
public class RestaurantService {

    private final RestaurantRepository restaurants;

    public RestaurantService(RestaurantRepository restaurants) {
        this.restaurants = restaurants;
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
    public Restaurant create(RestaurantRequest req) {
        Restaurant r = new Restaurant(req.name(), req.cuisine(), req.address(), req.lat(), req.lng());
        apply(r, req);
        return restaurants.save(r);
    }

    @Transactional
    public Restaurant update(UUID id, RestaurantRequest req, CurrentUser user) {
        Restaurant r = get(id);
        if (!RestaurantAccess.canManage(user, id)) {
            throw ApiException.forbidden("You can only edit your own restaurant");
        }
        apply(r, req);
        return r; // changes are flushed when the transaction commits
    }

    @Transactional
    public Restaurant setActive(UUID id, boolean active) {
        Restaurant r = get(id);
        r.setActive(active);
        return r;
    }

    private static void apply(Restaurant r, RestaurantRequest req) {
        r.setName(req.name());
        r.setDescription(req.description());
        r.setCuisine(req.cuisine());
        r.setAddress(req.address());
        r.setLat(req.lat());
        r.setLng(req.lng());
        r.setImageUrl(req.imageUrl());
        if (req.avgPrepMinutes() != null) {
            r.setAvgPrepMinutes(req.avgPrepMinutes());
        }
    }

    private static boolean isBlank(String s) {
        return s == null || s.isBlank();
    }

    /** Lower-cases user input and escapes LIKE wildcards so "50%" is searched literally. */
    static String escapeLike(String s) {
        return s.trim().toLowerCase()
            .replace("!", "!!")
            .replace("%", "!%")
            .replace("_", "!_");
    }
}

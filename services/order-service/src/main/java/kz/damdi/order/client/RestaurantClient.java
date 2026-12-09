package kz.damdi.order.client;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.ServiceUnavailableException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Talks to restaurant-service. The response records mirror restaurant-service's DTOs. */
@Component
public class RestaurantClient {

    private static final Logger log = LoggerFactory.getLogger(RestaurantClient.class);

    private final RestClient http;

    public RestaurantClient(@Qualifier("restaurantRestClient") RestClient http) {
        this.http = http;
    }

    public record LookupRequest(UUID restaurantId, List<UUID> itemIds) {
    }

    /** openNow/opensAt: null from a restaurant-service older than phase 2, which means "open". */
    public record LookupResponse(UUID restaurantId, String restaurantName, String address, double lat, double lng,
                                 boolean active, int avgPrepMinutes, List<Item> items, Boolean openNow,
                                 Instant opensAt) {
        public record Item(UUID id, String name, long priceMinor, boolean available) {
        }
    }

    /** Current restaurant data and item prices; prices from the client are never trusted. */
    public LookupResponse lookup(UUID restaurantId, List<UUID> itemIds) {
        try {
            return http.post().uri("/internal/menu-items/lookup")
                .body(new LookupRequest(restaurantId, itemIds))
                .retrieve()
                .body(LookupResponse.class);
        } catch (HttpClientErrorException.NotFound e) {
            throw ApiException.badRequest("Restaurant not found");
        } catch (RestClientException e) {
            log.error("restaurant-service call failed: {}", e.getMessage());
            throw new ServiceUnavailableException("Restaurants are temporarily unavailable");
        }
    }

    public record DishRatingRequest(int count, BigDecimal average) {
    }

    /**
     * Sends a dish's rating totals (count and average over all its ratings, so a repeated call
     * changes nothing). Throws (503) if restaurant-service does not answer: the rating rolls back.
     */
    public void setDishRating(UUID menuItemId, int count, BigDecimal average) {
        try {
            http.put().uri("/internal/menu-items/{id}/rating", menuItemId)
                .body(new DishRatingRequest(count, average))
                .retrieve()
                .toBodilessEntity();
        } catch (RestClientException e) {
            log.error("restaurant-service call failed: {}", e.getMessage());
            throw new ServiceUnavailableException("Ratings are temporarily unavailable. Please try again.");
        }
    }

    public record TokenVersionRequest(int version) {
    }

    /**
     * Tells restaurant-service that this user's tokens below this version are revoked. Throws
     * (503) if it does not answer, so the caller's change rolls back instead of half-applying.
     */
    public void raiseTokenVersion(UUID userId, int version) {
        try {
            http.put().uri("/internal/users/{userId}/token-version", userId)
                .body(new TokenVersionRequest(version))
                .retrieve()
                .toBodilessEntity();
        } catch (RestClientException e) {
            log.error("restaurant-service call failed: {}", e.getMessage());
            throw new ServiceUnavailableException("Restaurant service is temporarily unavailable");
        }
    }
}

package kz.damdi.order.client;

import java.util.List;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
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

    public record LookupResponse(UUID restaurantId, String restaurantName, String address, double lat, double lng,
                                 boolean active, int avgPrepMinutes, List<Item> items) {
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
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Restaurants are temporarily unavailable");
        }
    }
}

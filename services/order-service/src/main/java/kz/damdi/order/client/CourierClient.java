package kz.damdi.order.client;

import java.util.UUID;
import kz.damdi.order.api.ServiceUnavailableException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Talks to courier-service: creates the courier profile when an admin adds a courier login. */
@Component
public class CourierClient {

    private static final Logger log = LoggerFactory.getLogger(CourierClient.class);

    private final RestClient http;

    public CourierClient(@Qualifier("courierRestClient") RestClient http) {
        this.http = http;
    }

    public record CreateCourierRequest(UUID userId, String name, String phone, String vehicle) {
    }

    public record CourierResponse(UUID id) {
    }

    /** Idempotent on userId in courier-service, so a retry never creates two profiles. */
    public UUID createProfile(UUID userId, String name, String phone, String vehicle) {
        try {
            CourierResponse r = http.post().uri("/internal/couriers")
                .body(new CreateCourierRequest(userId, name, phone, vehicle))
                .retrieve()
                .body(CourierResponse.class);
            return r.id();
        } catch (RestClientException e) {
            log.error("courier-service call failed: {}", e.getMessage());
            throw new ServiceUnavailableException("Courier service is temporarily unavailable");
        }
    }

    public record SyncCourierRequest(String name, String phone, Boolean active) {
    }

    /**
     * Keeps courier-service's copy (name/phone shown while tracking) in step with the login, and
     * deactivates the courier when the user is blocked. Null fields are not changed. Called inside
     * our transaction: if it fails, our change is rolled back too (503), so both stay the same.
     */
    public void sync(UUID userId, String name, String phone, Boolean active) {
        try {
            http.patch().uri("/internal/couriers/by-user/{userId}", userId)
                .body(new SyncCourierRequest(name, phone, active))
                .retrieve()
                .toBodilessEntity();
        } catch (RestClientException e) {
            log.error("courier-service call failed: {}", e.getMessage());
            throw new ServiceUnavailableException("Courier service is temporarily unavailable");
        }
    }

    /**
     * What courier-service needs to offer an order to couriers, or to stop offering it.
     * cashToCollectMinor: what the courier collects at the door (0 when paid by card).
     */
    public record OrderUpdate(UUID orderId, String status, UUID courierId, UUID restaurantId, UUID customerId,
                              String restaurantName, String restaurantAddress, double pickupLat, double pickupLng,
                              String dropoffAddress, double dropoffLat, double dropoffLng, long cashToCollectMinor) {
    }

    /**
     * Tells courier-service about a status change that matters for offering the order (cooking
     * started, ready, cancelled). Best effort, called after our commit: the kitchen's step must
     * not fail because courier-service is down. The order then simply stays in the open list,
     * where couriers can take it by hand and the admin sees it in the alert.
     */
    public void orderUpdated(OrderUpdate update) {
        try {
            http.put().uri("/internal/dispatches/{orderId}", update.orderId())
                .body(update)
                .retrieve()
                .toBodilessEntity();
        } catch (RestClientException e) {
            log.warn("courier-service not told about order update orderId={} status={}: {}", update.orderId(),
                update.status(), e.getMessage());
        }
    }
}

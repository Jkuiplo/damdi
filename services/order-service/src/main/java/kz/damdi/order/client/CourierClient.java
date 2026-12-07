package kz.damdi.order.client;

import java.util.UUID;
import kz.damdi.order.api.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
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
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Courier service is temporarily unavailable");
        }
    }
}

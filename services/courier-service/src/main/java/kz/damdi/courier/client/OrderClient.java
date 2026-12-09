package kz.damdi.courier.client;

import java.util.UUID;
import kz.damdi.courier.api.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import org.springframework.web.client.HttpClientErrorException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

/** Talks to order-service's /internal API. OrderView holds only the fields we use. */
@Component
public class OrderClient {

    private static final Logger log = LoggerFactory.getLogger(OrderClient.class);

    private final RestClient http;

    public OrderClient(@Qualifier("orderRestClient") RestClient http) {
        this.http = http;
    }

    public record OrderView(UUID id, UUID customerId, UUID restaurantId, UUID courierId, String status,
                            double pickupLat, double pickupLng, double dropoffLat, double dropoffLng) {
    }

    record AssignRequest(UUID courierId) {
    }

    record StatusRequest(String to, String reason) {
    }

    public OrderView get(UUID orderId) {
        return call(() -> http.get().uri("/internal/orders/{id}", orderId).retrieve().body(OrderView.class));
    }

    /** Fails with 409 if another courier was faster or the order is not claimable. */
    public OrderView assignCourier(UUID orderId, UUID courierId) {
        return call(() -> http.post().uri("/internal/orders/{id}/assign-courier", orderId)
            .body(new AssignRequest(courierId)).retrieve().body(OrderView.class));
    }

    /** The courier gives the order back before pickup. 409 if picked up or not theirs. */
    public OrderView unassignCourier(UUID orderId, UUID courierId) {
        return call(() -> http.post().uri("/internal/orders/{id}/unassign-courier", orderId)
            .body(new AssignRequest(courierId)).retrieve().body(OrderView.class));
    }

    record ReassignRequest(UUID courierId, UUID adminUserId, String reason) {
    }

    /** An admin hands the order to another courier (order-service writes the audit entry). */
    public OrderView reassignCourier(UUID orderId, UUID courierId, UUID adminUserId, String reason) {
        return call(() -> http.post().uri("/internal/orders/{id}/reassign-courier", orderId)
            .body(new ReassignRequest(courierId, adminUserId, reason)).retrieve().body(OrderView.class));
    }

    public OrderView markDelivered(UUID orderId) {
        return call(() -> http.post().uri("/internal/orders/{id}/status", orderId)
            .body(new StatusRequest("DELIVERED", "Delivery photo verified")).retrieve().body(OrderView.class));
    }

    /** Maps order-service answers to ours: its 4xx stay 4xx for our client, anything else is 503. */
    private static OrderView call(java.util.function.Supplier<OrderView> request) {
        try {
            return request.get();
        } catch (HttpClientErrorException.NotFound e) {
            throw ApiException.notFound("Order");
        } catch (HttpClientErrorException.Conflict | HttpClientErrorException.Forbidden e) {
            throw ApiException.conflict(detailOf(e));
        } catch (RestClientException e) {
            log.error("order-service call failed: {}", e.getMessage());
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "Orders are temporarily unavailable");
        }
    }

    private static String detailOf(HttpClientErrorException e) {
        var problem = e.getResponseBodyAs(org.springframework.http.ProblemDetail.class);
        return problem != null && problem.getDetail() != null ? problem.getDetail() : "Order cannot be changed now";
    }
}

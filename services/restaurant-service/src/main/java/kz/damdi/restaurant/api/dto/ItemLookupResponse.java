package kz.damdi.restaurant.api.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * What order-service needs to build an order: the restaurant's location and the
 * current name and price of each requested item. Items that do not exist in this
 * restaurant are left out; order-service rejects the order in that case.
 * openNow/opensAt (phase 2): see OpenStatus; order-service refuses orders while closed.
 */
public record ItemLookupResponse(UUID restaurantId, String restaurantName, String address,
                                 double lat, double lng, boolean active, int avgPrepMinutes,
                                 List<Item> items, boolean openNow, Instant opensAt) {

    public record Item(UUID id, String name, long priceMinor, boolean available) {
    }
}

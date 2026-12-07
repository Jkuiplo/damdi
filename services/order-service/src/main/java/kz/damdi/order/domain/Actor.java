package kz.damdi.order.domain;

import java.util.UUID;

/**
 * Who is acting on an order, as far as the domain rules care. Built from the JWT
 * by the web layer, so the domain does not depend on Spring Security.
 *
 * @param id           user id, or the service name for SERVICE calls (for the audit trail)
 * @param role         one of the Roles constants
 * @param userId       the user's UUID (null for SERVICE)
 * @param restaurantId set for restaurant staff/owners
 * @param courierId    set for couriers
 */
public record Actor(String id, String role, UUID userId, UUID restaurantId, UUID courierId) {
}

package kz.damdi.order.api.dto;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import kz.damdi.order.domain.DeliveryAddress;
import kz.damdi.order.domain.Order;
import kz.damdi.order.domain.OrderItem;
import kz.damdi.order.domain.OrderStatus;
import kz.damdi.order.domain.OrderStatusChange;
import kz.damdi.order.domain.PaymentMethod;
import kz.damdi.order.domain.PaymentStatus;
import kz.damdi.order.domain.Roles;

/**
 * Order view for every role. Money fields are nullable: restaurant staff get them
 * as null (the brief: staff see no financial data), see {@link #forViewer}.
 * Contact details ({@code address}, {@code contactPhone}) are null for viewers who may not
 * see them, see {@link #withoutAddress}; {@code dropoffAddress} is always there.
 */
public record OrderDto(
    UUID id, UUID customerId, UUID restaurantId, String restaurantName, String restaurantAddress,
    double pickupLat, double pickupLng, String dropoffAddress, double dropoffLat, double dropoffLng,
    String comment, UUID courierId, OrderStatus status,
    Long itemsTotalMinor, Long deliveryFeeMinor, Long totalMinor, int prepMinutes,
    Instant createdAt, Instant updatedAt, List<Item> items, List<StatusChange> history,
    DeliveryAddress address, String contactPhone, PaymentMethod paymentMethod, PaymentStatus paymentStatus, Long courierEarningsMinor) {

    public record Item(UUID menuItemId, String name, Long unitPriceMinor, int quantity) {
        static Item from(OrderItem i) {
            return new Item(i.getMenuItemId(), i.getName(), i.getUnitPriceMinor(), i.getQuantity());
        }
    }

    public record StatusChange(OrderStatus from, OrderStatus to, String actorRole, String reason,
                               boolean forced, Instant at) {
        static StatusChange from(OrderStatusChange c) {
            // actor id is left out on purpose: clients only need to know which role acted
            return new StatusChange(c.getFromStatus(), c.getToStatus(), c.getActorRole(), c.getReason(),
                c.isForced(), c.getChangedAt());
        }
    }

    /** Hides prices and totals from restaurant staff; everyone else gets the full view. */
    public static OrderDto forViewer(Order o, String viewerRole) {
        OrderDto full = from(o, Roles.COURIER.equals(viewerRole) ? o.getCourierEarningsMinor() : null);
        if (!Roles.RESTAURANT_STAFF.equals(viewerRole)) {
            return full;
        }
        return new OrderDto(full.id, full.customerId, full.restaurantId, full.restaurantName, full.restaurantAddress,
            full.pickupLat, full.pickupLng, full.dropoffAddress, full.dropoffLat, full.dropoffLng, full.comment,
            full.courierId, full.status, null, null, null, full.prepMinutes, full.createdAt, full.updatedAt,
            full.items.stream().map(i -> new Item(i.menuItemId, i.name, null, i.quantity)).toList(),
            full.history, full.address, full.contactPhone, full.paymentMethod, full.paymentStatus, null);
    }

    public OrderDto withoutAddress(boolean keepPhone) {
        return new OrderDto(id, customerId, restaurantId, restaurantName, restaurantAddress, pickupLat, pickupLng,
            dropoffAddress, dropoffLat, dropoffLng, comment, courierId, status, itemsTotalMinor, deliveryFeeMinor,
            totalMinor, prepMinutes, createdAt, updatedAt, items, history, null, keepPhone ? contactPhone : null, paymentMethod, paymentStatus, courierEarningsMinor);
    }

    public static OrderDto from(Order o) {
        return from(o, null);
    }

    private static OrderDto from(Order o, Long earnings) {
        return new OrderDto(o.getId(), o.getCustomerId(), o.getRestaurantId(), o.getRestaurantName(),
            o.getRestaurantAddress(), o.getPickupLat(), o.getPickupLng(), o.getDropoffAddress(),
            o.getDropoffLat(), o.getDropoffLng(), o.getComment(), o.getCourierId(), o.getStatus(),
            o.getItemsTotalMinor(), o.getDeliveryFeeMinor(), o.getTotalMinor(), o.getPrepMinutes(),
            o.getCreatedAt(), o.getUpdatedAt(),
            o.getItems().stream().map(Item::from).toList(),
            o.getHistory().stream().map(StatusChange::from).toList(),
            o.getAddress(), o.getContactPhone(), o.getPaymentMethod(), o.paymentStatus(), earnings);
    }
}

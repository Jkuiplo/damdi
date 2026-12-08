package kz.damdi.restaurant.api.dto;

import jakarta.validation.constraints.NotNull;

/** false = pause (closed right now, e.g. the kitchen is overloaded), true = resume. */
public record AcceptingOrdersRequest(@NotNull Boolean acceptingOrders) {
}

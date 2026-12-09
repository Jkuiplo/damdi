package kz.damdi.order.api.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

/** The part of an order that decides its price: what, from where, to where. */
public record QuoteRequest(
    @NotNull UUID restaurantId,
    @NotEmpty @Size(max = 50) List<CreateOrderRequest.@Valid Line> items,
    @DecimalMin("-90") @DecimalMax("90") double dropoffLat,
    @DecimalMin("-180") @DecimalMax("180") double dropoffLng) {
}

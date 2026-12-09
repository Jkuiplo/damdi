package kz.damdi.order.api.dto;

/**
 * What an order would cost now, computed exactly like a real order (server prices, server fee).
 * The checkout shows these numbers and sends totalMinor back as expectedTotalMinor.
 */
public record QuoteDto(long itemsTotalMinor, long deliveryFeeMinor, long totalMinor, double distanceKm) {
}

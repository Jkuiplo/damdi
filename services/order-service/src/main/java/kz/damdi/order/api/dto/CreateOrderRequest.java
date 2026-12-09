package kz.damdi.order.api.dto;

import jakarta.validation.Valid;
import jakarta.validation.constraints.DecimalMax;
import jakarta.validation.constraints.DecimalMin;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotEmpty;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.PositiveOrZero;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;
import kz.damdi.order.domain.DeliveryAddress;
import kz.damdi.order.domain.PaymentMethod;

/**
 * What the customer sends. Note: no prices here; they are looked up server-side.
 * Phase 4 fields (address, contactPhone, paymentMethod, expectedTotalMinor) are optional,
 * so a client that only sends dropoffAddress keeps working.
 */
public record CreateOrderRequest(
    @NotNull UUID restaurantId,
    @NotEmpty @Size(max = 50) List<@Valid Line> items,
    /** Required unless {@code address} is given; then it is built from the address. */
    @Size(max = 300) String dropoffAddress,
    @DecimalMin("-90") @DecimalMax("90") double dropoffLat,
    @DecimalMin("-180") @DecimalMax("180") double dropoffLng,
    /** The note for the courier. */
    @Size(max = 500) String comment,
    @Valid Address address,
    /** Missing: the phone from the customer's profile. */
    @Size(max = 30) @Pattern(regexp = "\\+?[0-9 ()-]{5,29}", message = "is not a phone number") String contactPhone,
    /** Missing: CASH. */
    PaymentMethod paymentMethod,
    /** The total the customer saw. If the server's total differs, the order is refused with 409. */
    @PositiveOrZero Long expectedTotalMinor) {

    /** The request shape used before phase 4. */
    public CreateOrderRequest(UUID restaurantId, List<Line> items, String dropoffAddress, double dropoffLat,
                              double dropoffLng, String comment) {
        this(restaurantId, items, dropoffAddress, dropoffLat, dropoffLng, comment, null, null, null, null);
    }

    public record Line(@NotNull UUID menuItemId, @Min(1) @Max(50) int quantity) {
    }

    public record Address(
        @NotBlank @Size(max = 120) String street,
        @NotBlank @Size(max = 20) String building,
        @Size(max = 10) String apartment,
        @Size(max = 10) String entrance,
        @Size(max = 10) String floor,
        @Size(max = 20) String intercom) {

        public DeliveryAddress toDomain() {
            return new DeliveryAddress(street, building, apartment, entrance, floor, intercom).normalized();
        }
    }
}

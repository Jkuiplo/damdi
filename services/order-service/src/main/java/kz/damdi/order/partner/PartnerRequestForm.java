package kz.damdi.order.partner;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

/**
 * What the landing page sends. {@code website} is the honeypot: the field is hidden from people,
 * so anything in it was filled in by a bot.
 */
public record PartnerRequestForm(
    @NotBlank @Size(min = 2, max = 100) String name,
    @NotBlank @Size(min = 2, max = 120) String restaurantName,
    @NotBlank @Size(max = 120)
    @Pattern(regexp = PartnerRequestForm.CONTACT, message = "must be a phone number or an email address")
    String contact,
    @Size(max = 1000) String message,
    String website) {

    /** A phone (same rule as checkout) or an email address. */
    static final String CONTACT = "^\\s*(\\+?[0-9 ()-]{5,29}|[^@\\s]+@[^@\\s]+\\.[^@\\s]+)\\s*$";
}

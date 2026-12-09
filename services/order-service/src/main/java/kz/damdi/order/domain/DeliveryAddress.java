package kz.damdi.order.domain;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;

/**
 * The structured delivery address. Street and building are required; the rest is optional.
 * Old orders have none of it (the embedded value is then null) and only the one-line address.
 */
@Embeddable
public record DeliveryAddress(
    @Column(name = "address_street") String street,
    @Column(name = "address_building") String building,
    @Column(name = "address_apartment") String apartment,
    @Column(name = "address_entrance") String entrance,
    @Column(name = "address_floor") String floor,
    @Column(name = "address_intercom") String intercom) {

    /** Same values with blanks turned into null and spaces trimmed. */
    public DeliveryAddress normalized() {
        return new DeliveryAddress(clean(street), clean(building), clean(apartment), clean(entrance), clean(floor),
            clean(intercom));
    }

    /**
     * The one-line address everyone already reads (courier app, staff, admin): street and building
     * only. Apartment, entrance, floor and intercom are shown only to those who may see contact details.
     */
    public String oneLine() {
        return street + " " + building;
    }

    private static String clean(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }
}

package kz.damdi.order.partner;

/** NEW → CONTACTED / REJECTED / CREATED, and back and forth between the first three; CREATED is final. */
public enum PartnerRequestStatus {
    NEW, CONTACTED, CREATED, REJECTED
}

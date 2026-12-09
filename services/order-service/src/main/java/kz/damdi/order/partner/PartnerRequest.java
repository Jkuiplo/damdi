package kz.damdi.order.partner;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.domain.TransitionDeniedException;

/** "We would like to sell on Dämdi": sent from the landing page, handled by an admin. */
@Entity
@Table(name = "partner_requests")
public class PartnerRequest {

    @Id
    private UUID id;
    private String name;
    @Column(name = "restaurant_name")
    private String restaurantName;
    private String contact;
    private String message;
    @Enumerated(EnumType.STRING)
    private PartnerRequestStatus status;
    private String note;
    @Column(name = "restaurant_id")
    private UUID restaurantId;
    @Column(name = "handled_by")
    private UUID handledBy;
    @Column(name = "ip_hash")
    private String ipHash;
    @Column(name = "created_at")
    private Instant createdAt;
    @Column(name = "updated_at")
    private Instant updatedAt;
    @Version
    private long version;   // two admins at once: the second save gets 409

    protected PartnerRequest() {
    }

    public PartnerRequest(String name, String restaurantName, String contact, String message, String ipHash,
                          Instant now) {
        this.id = UUID.randomUUID();
        this.name = name;
        this.restaurantName = restaurantName;
        this.contact = contact;
        this.message = message;
        this.ipHash = ipHash;
        this.status = PartnerRequestStatus.NEW;
        this.createdAt = now;
        this.updatedAt = now;
    }

    /**
     * Admin moves the request on. CREATED needs the new restaurant's id and is final: the
     * restaurant exists now, "back to new" would only confuse.
     */
    public void changeStatus(PartnerRequestStatus to, UUID createdRestaurantId, UUID admin, Instant now) {
        if (status == PartnerRequestStatus.CREATED) {
            throw TransitionDeniedException.wrongState("A restaurant was already created for this request");
        }
        if ((to == PartnerRequestStatus.CREATED) != (createdRestaurantId != null)) {
            throw ApiException.badRequest(to == PartnerRequestStatus.CREATED
                ? "restaurantId is needed to mark the request CREATED"
                : "restaurantId is only for status CREATED");
        }
        status = to;
        restaurantId = createdRestaurantId;
        handledBy = admin;
        updatedAt = now;
    }

    public void setNote(String note, UUID admin, Instant now) {
        this.note = note == null || note.isBlank() ? null : note.strip();
        this.handledBy = admin;
        this.updatedAt = now;
    }

    public UUID getId() { return id; }
    public String getName() { return name; }
    public String getRestaurantName() { return restaurantName; }
    public String getContact() { return contact; }
    public String getMessage() { return message; }
    public PartnerRequestStatus getStatus() { return status; }
    public String getNote() { return note; }
    public UUID getRestaurantId() { return restaurantId; }
    public UUID getHandledBy() { return handledBy; }
    public Instant getCreatedAt() { return createdAt; }
    public Instant getUpdatedAt() { return updatedAt; }
}

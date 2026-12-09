package kz.damdi.order.support;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import jakarta.persistence.Version;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "support_conversations")
public class SupportConversation {

    @Id
    private UUID id;
    @Column(name = "customer_id")
    private UUID customerId;
    @Enumerated(EnumType.STRING)
    private ConversationStatus status;
    @Enumerated(EnumType.STRING)
    @Column(name = "last_author")
    private Author lastAuthor;
    @Column(name = "last_message_at")
    private Instant lastMessageAt;
    @Column(name = "created_at")
    private Instant createdAt;
    @Version
    private long version;

    protected SupportConversation() {
    }

    public SupportConversation(UUID customerId, Instant now) {
        this.id = UUID.randomUUID();
        this.customerId = customerId;
        this.status = ConversationStatus.BOT;
        this.createdAt = now;
    }

    void messageAdded(Author author, Instant at) {
        lastAuthor = author;
        lastMessageAt = at;
    }

    void setStatus(ConversationStatus status) {
        this.status = status;
    }

    public UUID getId() { return id; }
    public UUID getCustomerId() { return customerId; }
    public ConversationStatus getStatus() { return status; }
    public Author getLastAuthor() { return lastAuthor; }
    public Instant getLastMessageAt() { return lastMessageAt; }
    public Instant getCreatedAt() { return createdAt; }
}

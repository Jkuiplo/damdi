package kz.damdi.order.support;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.util.UUID;

@Entity
@Table(name = "support_messages")
public class SupportMessage {

    @Id
    private UUID id;
    @Column(name = "conversation_id")
    private UUID conversationId;
    @Enumerated(EnumType.STRING)
    private Author author;
    @Column(name = "admin_id")
    private UUID adminId;
    private String text;
    @Column(name = "request_id")
    private UUID requestId;
    @Column(name = "created_at")
    private Instant createdAt;

    protected SupportMessage() {
    }

    public SupportMessage(UUID conversationId, Author author, UUID adminId, String text, Instant createdAt) {
        this.id = UUID.randomUUID();
        this.conversationId = conversationId;
        this.author = author;
        this.adminId = adminId;
        this.text = text;
        this.createdAt = createdAt;
    }

    SupportMessage withRequestId(UUID id) {
        requestId = id;
        return this;
    }

    public UUID getId() { return id; }
    public UUID getConversationId() { return conversationId; }
    public Author getAuthor() { return author; }
    public UUID getAdminId() { return adminId; }
    public String getText() { return text; }
    public Instant getCreatedAt() { return createdAt; }
}

package kz.damdi.order.support;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface SupportMessageRepository extends JpaRepository<SupportMessage, UUID> {

    Optional<SupportMessage> findByConversationIdAndRequestId(UUID conversationId, UUID requestId);

    List<SupportMessage> findByConversationIdOrderByCreatedAtAsc(UUID conversationId);

    Optional<SupportMessage> findFirstByConversationIdOrderByCreatedAtDesc(UUID conversationId);

    /** Newest first; reversed by the caller. */
    List<SupportMessage> findByConversationIdOrderByCreatedAtDesc(UUID conversationId, Pageable page);

    @Query("""
        SELECT count(m) FROM SupportMessage m
        WHERE m.conversationId = :conversationId AND m.author = kz.damdi.order.support.Author.CUSTOMER
          AND m.createdAt > :since""")
    long countFromCustomerSince(UUID conversationId, Instant since);
}

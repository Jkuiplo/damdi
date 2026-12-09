package kz.damdi.order.support;

import jakarta.persistence.LockModeType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

public interface SupportConversationRepository extends JpaRepository<SupportConversation, UUID> {

    Optional<SupportConversation> findByCustomerId(UUID customerId);

    /**
     * Row lock (SELECT ... FOR UPDATE) for every write: the customer, the bot's reply and an admin
     * may change one conversation at the same moment; they take turns instead of failing.
     */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM SupportConversation c WHERE c.customerId = :customerId")
    Optional<SupportConversation> lockByCustomerId(UUID customerId);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT c FROM SupportConversation c WHERE c.id = :id")
    Optional<SupportConversation> lockById(UUID id);

    /** The admin inbox: waiting for an operator first, then the most recent. */
    @Query("""
        SELECT c FROM SupportConversation c
        WHERE c.status IN :statuses AND c.lastMessageAt IS NOT NULL
        ORDER BY CASE WHEN c.status = kz.damdi.order.support.ConversationStatus.NEEDS_HUMAN THEN 0 ELSE 1 END,
                 c.lastMessageAt DESC""")
    Page<SupportConversation> inbox(Collection<ConversationStatus> statuses, Pageable page);

    /** Waiting for an operator: handed over, or a human conversation where the customer wrote last. */
    @Query("""
        SELECT count(c) FROM SupportConversation c
        WHERE c.status = kz.damdi.order.support.ConversationStatus.NEEDS_HUMAN
           OR (c.status = kz.damdi.order.support.ConversationStatus.HUMAN
               AND c.lastAuthor = kz.damdi.order.support.Author.CUSTOMER)""")
    long countWaiting();

    @Query("SELECT c.status, count(c) FROM SupportConversation c WHERE c.lastMessageAt IS NOT NULL GROUP BY c.status")
    List<Object[]> countByStatus();
}

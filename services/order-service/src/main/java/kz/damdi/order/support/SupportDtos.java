package kz.damdi.order.support;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import kz.damdi.order.api.dto.PageDto;

/** Request and response shapes of the support chat. */
public final class SupportDtos {

    private SupportDtos() {
    }

    public static final int MAX_MESSAGE = 1000;

    public record NewMessage(@NotBlank @Size(max = MAX_MESSAGE) String text, UUID requestId) {
    }

    /** authorName: for ADMIN messages the operator's name (admin views only; customers see "Operator"). */
    public record MessageDto(UUID id, Author author, String authorName, String text, Instant createdAt) {
    }

    /** What the customer sees. id is null before the first message. */
    public record ConversationDto(UUID id, ConversationStatus status, List<MessageDto> messages) {
    }

    /** waiting: an operator should answer (handed over, or the customer wrote last to an operator). */
    public record InboxItem(UUID id, UUID customerId, String customerName, ConversationStatus status, boolean waiting,
                            Author lastAuthor, String lastText, Instant lastMessageAt) {
    }

    public record Inbox(PageDto<InboxItem> conversations, Map<String, Long> counts, long waiting) {
    }

    public record AdminConversationDto(UUID id, UUID customerId, String customerName, String customerEmail, String customerRole,
                                       ConversationStatus status, boolean waiting, List<MessageDto> messages) {
    }
}

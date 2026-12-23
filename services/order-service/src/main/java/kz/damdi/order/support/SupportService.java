package kz.damdi.order.support;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.EnumSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.dto.PageDto;
import kz.damdi.order.domain.Order;
import kz.damdi.order.domain.User;
import kz.damdi.order.repository.OrderRepository;
import kz.damdi.order.repository.UserRepository;
import kz.damdi.order.support.SupportAssistant.AssistantException;
import kz.damdi.order.support.SupportAssistant.OrderSummary;
import kz.damdi.order.support.SupportAssistant.Reply;
import kz.damdi.order.support.SupportAssistant.Turn;
import kz.damdi.order.support.SupportDtos.AdminConversationDto;
import kz.damdi.order.support.SupportDtos.ConversationDto;
import kz.damdi.order.support.SupportDtos.Inbox;
import kz.damdi.order.support.SupportDtos.InboxItem;
import kz.damdi.order.support.SupportDtos.MessageDto;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * The support chat. A customer message is answered in three steps:
 *  1. save it (own short transaction: it is never lost, whatever happens next);
 *  2. if the bot is in charge, ask the assistant, OUTSIDE any transaction (a slow provider must
 *     not hold a database connection);
 *  3. save the bot's reply (or, when the assistant failed, a fixed "an operator will reply" text)
 *     and hand over to a human when the bot asked for it. If an admin took over in the meantime,
 *     the bot's reply is dropped.
 * Message texts are never logged: ids and statuses only.
 */
@Service
public class SupportService {

    private static final Logger log = LoggerFactory.getLogger(SupportService.class);

    static final String FALLBACK = "Thanks for your message. An operator will reply here soon.";
    static final int HISTORY_FOR_BOT = 10;
    static final int ORDERS_FOR_BOT = 5;
    static final Duration ORDERS_WINDOW = Duration.ofDays(30);
    static final int PER_MINUTE = 10;
    static final int PER_DAY = 100;
    private static final int MAX_PAGE = 100;

    private final SupportConversationRepository conversations;
    private final SupportMessageRepository messages;
    private final OrderRepository orders;
    private final UserRepository users;
    private final SupportAssistant assistant;
    private final TransactionTemplate tx;
    private final TransactionTemplate readOnly;
    private final Clock clock;

    public SupportService(SupportConversationRepository conversations, SupportMessageRepository messages,
                          OrderRepository orders, UserRepository users, SupportAssistant assistant,
                          PlatformTransactionManager txManager, Clock clock) {
        this.conversations = conversations;
        this.messages = messages;
        this.orders = orders;
        this.users = users;
        this.assistant = assistant;
        this.tx = new TransactionTemplate(txManager);
        this.readOnly = new TransactionTemplate(txManager);
        this.readOnly.setReadOnly(true);
        this.clock = clock;
    }

    // ---- customer

    public ConversationDto myConversation(UUID customerId) {
        return readOnly.execute(s -> conversations.findByCustomerId(customerId)
            .map(c -> new ConversationDto(c.getId(), c.getStatus(), messagesOf(c.getId(), false)))
            .orElseGet(() -> new ConversationDto(null, ConversationStatus.BOT, List.of())));
    }

    /** Synchronous: returns once the bot has answered (or failed), so the reply is in the result. */
    public ConversationDto send(UUID customerId, String text) {
        return send(customerId, text, null, false);
    }

    public ConversationDto send(UUID customerId, String text, UUID requestId, boolean courier) {
        ensureConversation(customerId);

        // 1. save the customer's message; collect what the bot may see
        Saved saved = tx.execute(s -> {
            SupportConversation c = conversations.lockByCustomerId(customerId).orElseThrow();
            Instant now = clock.instant();
            if (replayed(c, requestId, Author.CUSTOMER, null, text)) return new Saved(c.getId(), null);
            checkRate(c.getId(), now);
            if (courier && c.getStatus() == ConversationStatus.BOT) {
                c.setStatus(ConversationStatus.NEEDS_HUMAN);
            }
            messages.save(new SupportMessage(c.getId(), Author.CUSTOMER, null, text.strip(), now).withRequestId(requestId));
            c.messageAdded(Author.CUSTOMER, now);
            log.info("Support message conversation={} author=CUSTOMER status={}", c.getId(), c.getStatus());
            boolean botTurn = c.getStatus() == ConversationStatus.BOT;
            return new Saved(c.getId(), botTurn ? botRequest(c.getId(), customerId, now) : null);
        });

        // 2. ask the bot, no transaction open
        if (saved.botRequest() != null) {
            Reply reply;
            try {
                reply = assistant.answer(saved.botRequest());
            } catch (AssistantException e) {
                log.warn("Support bot failed conversation={} kind={}", saved.id(), e.kind());
                reply = new Reply(FALLBACK, true);
            } catch (RuntimeException e) {
                log.error("Support bot failed conversation={} kind={}", saved.id(), e.getClass().getSimpleName());
                reply = new Reply(FALLBACK, true);
            }
            // 3. save the answer, unless an operator took over meanwhile
            Reply answer = reply;
            tx.executeWithoutResult(s -> {
                SupportConversation c = conversations.lockById(saved.id()).orElseThrow();
                if (c.getStatus() != ConversationStatus.BOT) {
                    log.info("Support bot reply dropped conversation={} status={}", c.getId(), c.getStatus());
                    return;
                }
                Instant now = clock.instant();
                messages.save(new SupportMessage(c.getId(), Author.BOT, null, answer.text(), now));
                c.messageAdded(Author.BOT, now);
                if (answer.needsHuman()) {
                    c.setStatus(ConversationStatus.NEEDS_HUMAN);
                }
                log.info("Support bot replied conversation={} needsHuman={}", c.getId(), answer.needsHuman());
            });
        }
        return myConversation(customerId);
    }

    private record Saved(UUID id, SupportAssistant.Request botRequest) {
    }

    /** Creates the customer's conversation once. Two first messages at once: one insert wins. */
    private void ensureConversation(UUID customerId) {
        try {
            tx.executeWithoutResult(s -> {
                if (conversations.findByCustomerId(customerId).isEmpty()) {
                    conversations.saveAndFlush(new SupportConversation(customerId, clock.instant()));
                }
            });
        } catch (DataIntegrityViolationException e) {
            // the other request created it: fine
        }
    }

    /** Counted in the database, so it holds with any number of replicas. */
    private void checkRate(UUID conversationId, Instant now) {
        if (messages.countFromCustomerSince(conversationId, now.minus(Duration.ofMinutes(1))) >= PER_MINUTE) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "You're sending messages too fast. "
                + "Please wait a minute.");
        }
        if (messages.countFromCustomerSince(conversationId, now.minus(Duration.ofDays(1))) >= PER_DAY) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "Daily message limit reached. "
                + "Please try again tomorrow.");
        }
    }

    /**
     * Everything the bot gets: the last messages of THIS conversation, and a whitelisted summary of
     * THIS customer's recent orders (no addresses, phones, names, comments or prices).
     */
    SupportAssistant.Request botRequest(UUID conversationId, UUID customerId, Instant now) {
        List<SupportMessage> recent = new ArrayList<>(
            messages.findByConversationIdOrderByCreatedAtDesc(conversationId, PageRequest.of(0, HISTORY_FOR_BOT)));
        recent = recent.reversed();
        List<Turn> history = recent.stream().map(m -> new Turn(m.getAuthor(), m.getText())).toList();
        List<OrderSummary> summaries = orders
            .findByCustomerIdOrderByCreatedAtDesc(customerId, PageRequest.of(0, ORDERS_FOR_BOT)).stream()
            .filter(o -> o.getCreatedAt().isAfter(now.minus(ORDERS_WINDOW)))
            .map(SupportService::summary)
            .toList();
        return new SupportAssistant.Request(history, summaries);
    }

    static OrderSummary summary(Order o) {
        String payment = o.getPaymentMethod().name().toLowerCase(Locale.ROOT) + ", "
            + o.paymentStatus().name().toLowerCase(Locale.ROOT).replace('_', ' ');
        return new OrderSummary(o.getId().toString().substring(0, 8).toUpperCase(Locale.ROOT),
            o.getRestaurantName(), o.getStatus().name(), o.getCreatedAt(), payment, o.getCourierId() != null);
    }

    // ---- admin

    public Inbox inbox(ConversationStatus status, int page, int size) {
        return readOnly.execute(s -> {
            Collection<ConversationStatus> statuses = status == null
                ? EnumSet.allOf(ConversationStatus.class) : Set.of(status);
            var found = conversations.inbox(statuses, PageRequest.of(Math.max(0, page), Math.clamp(size, 1, MAX_PAGE)));
            Map<UUID, String> names = names(found.getContent().stream().map(SupportConversation::getCustomerId).toList());
            Map<String, Long> counts = new LinkedHashMap<>();
            for (ConversationStatus st : ConversationStatus.values()) {
                counts.put(st.name(), 0L);
            }
            for (Object[] row : conversations.countByStatus()) {
                counts.put(((ConversationStatus) row[0]).name(), (Long) row[1]);
            }
            return new Inbox(PageDto.from(found, c -> new InboxItem(c.getId(), c.getCustomerId(),
                names.get(c.getCustomerId()), c.getStatus(), waiting(c), c.getLastAuthor(),
                messages.findFirstByConversationIdOrderByCreatedAtDesc(c.getId())
                    .map(m -> preview(m.getText())).orElse(null),
                c.getLastMessageAt())), counts, conversations.countWaiting());
        });
    }

    public long waitingCount() {
        return readOnly.execute(s -> conversations.countWaiting());
    }

    public AdminConversationDto conversation(UUID id) {
        return readOnly.execute(s -> adminView(find(id)));
    }

    /** An operator answers: from now on the bot is silent in this conversation. */
    public AdminConversationDto reply(UUID id, String text, UUID adminId) {
        return reply(id, text, adminId, null);
    }

    // The conversation row is locked before checking a retry, also across replicas.
    private boolean replayed(SupportConversation c, UUID key, Author author, UUID adminId, String text) {
        if (key == null) return false;
        return messages.findByConversationIdAndRequestId(c.getId(), key).map(previous -> {
            if (previous.getAuthor() != author || !Objects.equals(previous.getAdminId(), adminId)
                || !previous.getText().equals(text.strip())) {
                throw ApiException.conflict("Message request already used");
            }
            return true;
        }).orElse(false);
    }

    public AdminConversationDto reply(UUID id, String text, UUID adminId, UUID requestId) {
        return tx.execute(s -> {
            SupportConversation c = conversations.lockById(id).orElseThrow(() -> ApiException.notFound("Conversation"));
            Instant now = clock.instant();
            if (replayed(c, requestId, Author.ADMIN, adminId, text)) return adminView(c);
            messages.save(new SupportMessage(c.getId(), Author.ADMIN, adminId, text.strip(), now).withRequestId(requestId));
            c.messageAdded(Author.ADMIN, now);
            c.setStatus(ConversationStatus.HUMAN);
            log.info("Support message conversation={} author=ADMIN admin={}", c.getId(), adminId);
            return adminView(c);
        });
    }

    /** The operator is done: the bot answers the next message again. */
    public AdminConversationDto handBack(UUID id, UUID adminId) {
        return tx.execute(s -> {
            SupportConversation c = conversations.lockById(id).orElseThrow(() -> ApiException.notFound("Conversation"));
            if (c.getStatus() != ConversationStatus.BOT) {
                c.setStatus(ConversationStatus.BOT);
                log.info("Support conversation handed back to the bot conversation={} admin={}", c.getId(), adminId);
            }
            return adminView(c);
        });
    }

    private SupportConversation find(UUID id) {
        return conversations.findById(id).orElseThrow(() -> ApiException.notFound("Conversation"));
    }

    private AdminConversationDto adminView(SupportConversation c) {
        User customer = users.findById(c.getCustomerId()).orElse(null);
        return new AdminConversationDto(c.getId(), c.getCustomerId(),
            customer == null ? null : customer.getFullName(), customer == null ? null : customer.getEmail(),
            customer == null ? null : customer.getRole(),
            c.getStatus(), waiting(c), messagesOf(c.getId(), true));
    }

    static boolean waiting(SupportConversation c) {
        return c.getStatus() == ConversationStatus.NEEDS_HUMAN
            || (c.getStatus() == ConversationStatus.HUMAN && c.getLastAuthor() == Author.CUSTOMER);
    }

    /** Operators' names: admins see who answered; customers see "Operator". */
    private List<MessageDto> messagesOf(UUID conversationId, boolean forAdmin) {
        List<SupportMessage> all = messages.findByConversationIdOrderByCreatedAtAsc(conversationId);
        Map<UUID, String> names = forAdmin
            ? names(all.stream().map(SupportMessage::getAdminId).filter(Objects::nonNull).toList())
            : Map.of();
        return all.stream().map(m -> new MessageDto(m.getId(), m.getAuthor(), authorName(m, forAdmin, names),
            m.getText(), m.getCreatedAt())).toList();
    }

    private static String authorName(SupportMessage m, boolean forAdmin, Map<UUID, String> names) {
        return switch (m.getAuthor()) {
            case CUSTOMER -> null;
            case BOT -> "Dämdi assistant";
            case ADMIN -> forAdmin ? names.getOrDefault(m.getAdminId(), "Operator") : "Operator";
        };
    }

    private Map<UUID, String> names(List<UUID> ids) {
        Map<UUID, String> names = new LinkedHashMap<>();
        users.findAllById(Set.copyOf(ids)).forEach(u -> names.put(u.getId(), u.getFullName()));
        return names;
    }

    private static String preview(String text) {
        return text.length() <= 120 ? text : text.substring(0, 119) + "…";
    }
}

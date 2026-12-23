package kz.damdi.order.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.clearInvocations;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.domain.Actor;
import kz.damdi.order.domain.DeliveryAddress;
import kz.damdi.order.domain.Order;
import kz.damdi.order.domain.OrderItem;
import kz.damdi.order.domain.PaymentMethod;
import kz.damdi.order.domain.Roles;
import kz.damdi.order.repository.OrderRepository;
import kz.damdi.order.repository.UserRepository;
import kz.damdi.order.support.SupportAssistant.AssistantException;
import kz.damdi.order.support.SupportAssistant.Reply;
import kz.damdi.order.support.SupportAssistant.Request;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.mockito.ArgumentCaptor;
import org.springframework.data.domain.Pageable;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.SimpleTransactionStatus;

class SupportServiceTest {

    static final Instant NOW = Instant.parse("2026-12-09T08:00:00Z");
    static final UUID CUSTOMER = UUID.randomUUID();

    SupportConversationRepository conversations = mock(SupportConversationRepository.class);
    SupportMessageRepository messages = mock(SupportMessageRepository.class);
    OrderRepository orders = mock(OrderRepository.class);
    UserRepository users = mock(UserRepository.class);
    SupportAssistant assistant = mock(SupportAssistant.class);
    SupportService service;
    SupportConversation conversation = new SupportConversation(CUSTOMER, NOW);
    List<SupportMessage> saved = new ArrayList<>();

    @BeforeEach
    void setUp() {
        PlatformTransactionManager tm = mock(PlatformTransactionManager.class);
        when(tm.getTransaction(any())).thenReturn(new SimpleTransactionStatus());
        service = new SupportService(conversations, messages, orders, users, assistant, tm,
            Clock.fixed(NOW, ZoneOffset.UTC));
        when(conversations.findByCustomerId(CUSTOMER)).thenReturn(Optional.of(conversation));
        when(conversations.lockByCustomerId(CUSTOMER)).thenReturn(Optional.of(conversation));
        when(conversations.lockById(conversation.getId())).thenReturn(Optional.of(conversation));
        when(messages.save(any())).thenAnswer(i -> {
            saved.add(i.getArgument(0));
            return i.getArgument(0);
        });
        when(messages.findByConversationIdOrderByCreatedAtDesc(eq(conversation.getId()), any(Pageable.class)))
            .thenAnswer(i -> saved.reversed());
        when(orders.findByCustomerIdOrderByCreatedAtDesc(eq(CUSTOMER), any(Pageable.class))).thenReturn(List.of());
    }

    @Test
    void theBotAnswers() {
        when(assistant.answer(any())).thenReturn(new Reply("Your order is cooking.", false));

        service.send(CUSTOMER, "  where is my order?  ");

        assertThat(saved).extracting(SupportMessage::getAuthor, SupportMessage::getText).containsExactly(
            tuple(Author.CUSTOMER, "where is my order?"),
            tuple(Author.BOT, "Your order is cooking."));
        assertThat(conversation.getStatus()).isEqualTo(ConversationStatus.BOT);
        assertThat(conversation.getLastAuthor()).isEqualTo(Author.BOT);
    }

    @Test
    void theBotHandsOverWhenItAsksForAHuman() {
        when(assistant.answer(any())).thenReturn(new Reply("Passing you to an operator.", true));

        service.send(CUSTOMER, "I want my money back");

        assertThat(saved.getLast().getText()).isEqualTo("Passing you to an operator.");
        assertThat(conversation.getStatus()).isEqualTo(ConversationStatus.NEEDS_HUMAN);
        assertThat(SupportService.waiting(conversation)).isTrue();
    }

    @Test
    void whenTheProviderFailsTheCustomerGetsTheFixedTextAndAHuman() {
        when(assistant.answer(any())).thenThrow(new AssistantException("HTTP_503", null));

        service.send(CUSTOMER, "hello");

        assertThat(saved.getLast().getAuthor()).isEqualTo(Author.BOT);
        assertThat(saved.getLast().getText()).isEqualTo(SupportService.FALLBACK);
        assertThat(conversation.getStatus()).isEqualTo(ConversationStatus.NEEDS_HUMAN);
    }

    @Test
    void anUnexpectedErrorIsHandledTheSameWay() {
        when(assistant.answer(any())).thenThrow(new IllegalStateException("boom"));

        service.send(CUSTOMER, "hello");

        assertThat(saved.getLast().getText()).isEqualTo(SupportService.FALLBACK);
        assertThat(conversation.getStatus()).isEqualTo(ConversationStatus.NEEDS_HUMAN);
    }

    @Test
    void theBotIsSilentOnceAnOperatorAnswered() {
        service.reply(conversation.getId(), "Hi, I'm Aida from support.", UUID.randomUUID());
        assertThat(conversation.getStatus()).isEqualTo(ConversationStatus.HUMAN);
        assertThat(SupportService.waiting(conversation)).isFalse();

        service.send(CUSTOMER, "thanks, where is it?");

        verify(assistant, never()).answer(any());
        assertThat(saved.getLast().getAuthor()).isEqualTo(Author.CUSTOMER);
        assertThat(SupportService.waiting(conversation)).isTrue();   // the customer wrote last
    }

    @Test
    void handBackLetsTheBotAnswerAgain() {
        conversation.setStatus(ConversationStatus.HUMAN);
        service.handBack(conversation.getId(), UUID.randomUUID());
        when(assistant.answer(any())).thenReturn(new Reply("ok", false));

        service.send(CUSTOMER, "hi again");

        verify(assistant).answer(any());
    }

    @Test
    void aBotReplyIsDroppedIfAnOperatorTookOverWhileWaiting() {
        when(assistant.answer(any())).thenAnswer(i -> {
            conversation.setStatus(ConversationStatus.HUMAN);   // an admin answered meanwhile
            return new Reply("late bot answer", false);
        });

        service.send(CUSTOMER, "hello");

        assertThat(saved).extracting(SupportMessage::getAuthor).containsExactly(Author.CUSTOMER);
        assertThat(conversation.getStatus()).isEqualTo(ConversationStatus.HUMAN);
    }

    @Test
    void theBotSeesOnlyWhitelistedFieldsOfTheCustomersOwnRecentOrders() {
        Order recent = order(NOW.minusSeconds(3600));
        Order old = order(NOW.minus(Duration.ofDays(40)));
        when(orders.findByCustomerIdOrderByCreatedAtDesc(eq(CUSTOMER), any(Pageable.class)))
            .thenReturn(List.of(recent, old));
        when(assistant.answer(any())).thenReturn(new Reply("ok", false));

        service.send(CUSTOMER, "where is my order?");

        ArgumentCaptor<Request> sent = ArgumentCaptor.forClass(Request.class);
        verify(assistant).answer(sent.capture());
        assertThat(sent.getValue().orders()).singleElement().satisfies(o -> {
            assertThat(o.shortId()).isEqualTo(recent.getId().toString().substring(0, 8).toUpperCase());
            assertThat(o.restaurantName()).isEqualTo("Plov Republic");
            assertThat(o.payment()).isEqualTo("card, paid");
        });
        String context = sent.getValue().toString()
            + SupportPrompt.orders(sent.getValue().orders(), ZoneId.of("Asia/Almaty"));
        assertThat(context).doesNotContain("Kenesary", "+7 701", "ring twice", "Aigerim", "300000");
        verify(orders).findByCustomerIdOrderByCreatedAtDesc(eq(CUSTOMER), any(Pageable.class));   // own orders only
    }

    @Test
    void theBotSeesOnlyTheLastTenMessages() {
        when(assistant.answer(any())).thenReturn(new Reply("ok", false));
        service.send(CUSTOMER, "hello");

        ArgumentCaptor<Pageable> page = ArgumentCaptor.forClass(Pageable.class);
        verify(messages).findByConversationIdOrderByCreatedAtDesc(eq(conversation.getId()), page.capture());
        assertThat(page.getValue().getPageSize()).isEqualTo(10);
    }

    @Test
    void tooManyMessagesAreRefusedBeforeAnythingIsSaved() {
        when(messages.countFromCustomerSince(eq(conversation.getId()), any())).thenReturn(10L);

        assertThatThrownBy(() -> service.send(CUSTOMER, "spam"))
            .isInstanceOf(ApiException.class).hasMessageContaining("too fast");
        assertThat(saved).isEmpty();
        verify(assistant, never()).answer(any());
    }

    @Test
    void theDailyLimitToo() {
        when(messages.countFromCustomerSince(eq(conversation.getId()), any()))
            .thenAnswer(i -> ((Instant) i.getArgument(1)).isBefore(NOW.minusSeconds(3600)) ? 100L : 0L);

        assertThatThrownBy(() -> service.send(CUSTOMER, "hi")).hasMessageContaining("Daily");
        verify(assistant, never()).answer(any());
    }

    @Test
    void customersSeeOperatorNotTheAdminsName() {
        service.reply(conversation.getId(), "Hello", UUID.randomUUID());
        when(messages.findByConversationIdOrderByCreatedAtAsc(conversation.getId())).thenReturn(saved);
        clearInvocations(users);

        var mine = service.myConversation(CUSTOMER);

        assertThat(mine.messages()).singleElement().extracting(m -> m.authorName()).isEqualTo("Operator");
        verify(users, never()).findAllById(any());
    }

    static Order order(Instant at) {
        Actor customer = new Actor(CUSTOMER.toString(), Roles.CUSTOMER, CUSTOMER, null, null);
        return Order.create(CUSTOMER, new Order.Pickup(UUID.randomUUID(), "Plov Republic", "Abay 1", 51.1, 71.4, 15),
            new Order.Dropoff("Kenesary 10, apt 5", 51.12, 71.42, "ring twice"),
            new Order.Checkout(new DeliveryAddress("Kenesary", "10", "5", null, null, null), "+7 701 555 0101",
                PaymentMethod.CARD),
            List.of(new OrderItem(UUID.randomUUID(), "Plov", 300_000, 1)), 50_000, customer, at);
    }

    @Test
    void courierGoesStraightToAdminAndRetryIsIdempotent() {
        UUID key = UUID.randomUUID();
        service.send(CUSTOMER, "Help", key, true);
        assertThat(conversation.getStatus()).isEqualTo(ConversationStatus.NEEDS_HUMAN);
        when(messages.findByConversationIdAndRequestId(conversation.getId(), key))
            .thenReturn(Optional.of(saved.getFirst()));
        service.send(CUSTOMER, "Help", key, true);
        assertThat(saved).hasSize(1);
        verify(assistant, never()).answer(any());
        assertThatThrownBy(() -> service.send(CUSTOMER, "Other", key, true))
            .isInstanceOf(ApiException.class);
    }

    @Test
    void retryDoesNotAskTheBotTwice() {
        UUID key = UUID.randomUUID();
        when(assistant.answer(any())).thenReturn(new Reply("Hi", false));
        service.send(CUSTOMER, "Hello", key, false);
        when(messages.findByConversationIdAndRequestId(conversation.getId(), key))
            .thenReturn(Optional.of(saved.getFirst()));
        service.send(CUSTOMER, "Hello", key, false);
        assertThat(saved).hasSize(2);
        verify(assistant).answer(any());
    }
}

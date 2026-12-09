package kz.damdi.order.support;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.util.List;
import kz.damdi.order.support.SupportAssistant.OrderSummary;
import kz.damdi.order.support.SupportAssistant.Request;
import kz.damdi.order.support.SupportAssistant.Turn;
import org.junit.jupiter.api.Test;

class DemoAssistantTest {

    final DemoAssistant demo = new DemoAssistant();
    static final List<OrderSummary> ORDERS = List.of(new OrderSummary("AB12CD34", "Plov Republic", "PICKED_UP",
        Instant.parse("2026-12-09T08:00:00Z"), "cash, pay on delivery", true));

    static Request ask(String text, List<OrderSummary> orders) {
        return new Request(List.of(new Turn(Author.CUSTOMER, text)), orders);
    }

    @Test
    void tellsTheLatestOrdersStatus() {
        var reply = demo.answer(ask("Where is my order?", ORDERS));
        assertThat(reply.needsHuman()).isFalse();
        assertThat(reply.text()).contains("#AB12CD34", "Plov Republic", "on the way");
    }

    @Test
    void noLiveTrackingHintForAFinishedOrder() {
        var done = List.of(new OrderSummary("AB12CD34", "Plov Republic", "DELIVERED",
            Instant.parse("2026-12-09T08:00:00Z"), "cash, paid", true));
        assertThat(demo.answer(ask("where is my order", done)).text()).endsWith("is delivered.");
        assertThat(demo.answer(ask("where is my order", ORDERS)).text()).contains("follow it live");
    }

    @Test
    void understandsRussianToo() {
        assertThat(demo.answer(ask("Где мой заказ?", ORDERS)).text()).contains("#AB12CD34");
    }

    @Test
    void handsOverWhenAskedForAPerson() {
        assertThat(demo.answer(ask("I want to talk to a human", ORDERS)).needsHuman()).isTrue();
        assertThat(demo.answer(ask("позовите оператора", ORDERS)).needsHuman()).isTrue();
    }

    @Test
    void handsOverWhenItDoesNotKnow() {
        assertThat(demo.answer(ask("my soup was cold, I want a refund", ORDERS)).needsHuman()).isTrue();
    }

    @Test
    void noOrders() {
        assertThat(demo.answer(ask("where is my order", List.of())).text()).contains("don't see any orders");
    }
}

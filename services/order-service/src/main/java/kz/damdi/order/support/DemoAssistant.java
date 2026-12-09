package kz.damdi.order.support;

import java.util.List;
import java.util.Locale;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

/**
 * Offline stand-in for the LLM (SUPPORT_ASSISTANT=demo, the local default): no key, no internet,
 * same answers every time, so the demo and the automated tests do not depend on Google.
 * It knows two things: the status of the customer's latest order, and when to call a human.
 */
@Component
@ConditionalOnProperty(name = "damdi.support.assistant", havingValue = "demo", matchIfMissing = true)
public class DemoAssistant implements SupportAssistant {

    private static final List<String> HUMAN = List.of("human", "person", "operator", "agent", "manager",
        "оператор", "человек", "менеджер", "адам");
    private static final List<String> ORDER = List.of("order", "where", "status", "when", "заказ", "где",
        "когда", "тапсырыс", "қайда");
    private static final List<String> HELLO = List.of("hello", "hi", "привет", "здравствуйте", "сәлем");

    @Override
    public Reply answer(Request request) {
        String last = request.history().isEmpty() ? ""
            : request.history().getLast().text().toLowerCase(Locale.ROOT);
        if (HUMAN.stream().anyMatch(last::contains)) {
            return new Reply("Of course, I'm passing you to an operator. They will reply here soon.", true);
        }
        if (ORDER.stream().anyMatch(last::contains)) {
            if (request.orders().isEmpty()) {
                return new Reply("I don't see any orders on your account in the last 30 days.", false);
            }
            OrderSummary o = request.orders().getFirst();
            boolean active = !List.of("DELIVERED", "CANCELLED").contains(o.status());
            return new Reply("Your latest order #" + o.shortId() + " from " + o.restaurantName() + " is "
                + SupportPrompt.statusText(o.status()) + "."
                + (active ? " You can follow it live on the order page." : ""), false);
        }
        if (HELLO.stream().anyMatch(last::startsWith)) {
            return new Reply("Hello! I'm the Dämdi assistant. Ask me about your order, or write \"operator\" "
                + "to talk to a person.", false);
        }
        return new Reply("I'm not sure I can help with that, so I'm passing you to an operator.", true);
    }
}

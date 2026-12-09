package kz.damdi.order.support;

import java.time.Instant;
import java.util.List;

/**
 * The support bot. Chosen by config (SUPPORT_ASSISTANT): "gemini" (Google Gemini) or "demo"
 * (offline, for local runs and tests). Implementations never see more than {@link Request}.
 */
public interface SupportAssistant {

    /** @throws AssistantException when no usable answer came back (the caller falls back to a human) */
    Reply answer(Request request);

    /** One message of the conversation, oldest first. */
    record Turn(Author author, String text) {
    }

    /**
     * The whitelisted context: only this customer's own recent orders, and only these fields
     * (no names, addresses, phone numbers). {@code shortId} is what the customer sees in the app.
     */
    record OrderSummary(String shortId, String restaurantName, String status, Instant placedAt, String payment,
                        boolean courierAssigned) {
    }

    record Request(List<Turn> history, List<OrderSummary> orders) {
    }

    /** needsHuman: the bot wants an operator to take over (it was unsure, or the customer asked). */
    record Reply(String text, boolean needsHuman) {
    }

    /** Why there is no answer; logged (the kind only), never shown to the customer. */
    class AssistantException extends RuntimeException {
        private final String kind;

        public AssistantException(String kind, Throwable cause) {
            super(kind, cause);
            this.kind = kind;
        }

        public String kind() {
            return kind;
        }
    }
}

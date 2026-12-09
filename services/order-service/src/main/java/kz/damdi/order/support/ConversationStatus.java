package kz.damdi.order.support;

/** BOT: the assistant answers. HUMAN: an admin took over, the bot is silent. NEEDS_HUMAN: waiting for an admin. */
public enum ConversationStatus {
    BOT, HUMAN, NEEDS_HUMAN
}

-- Phase 8: customer support chat (bot first, a human admin when needed).
CREATE TABLE support_conversations (
    id               UUID PRIMARY KEY,
    customer_id      UUID         NOT NULL UNIQUE REFERENCES users (id),   -- one ongoing chat per customer
    status           VARCHAR(20)  NOT NULL DEFAULT 'BOT'
                     CHECK (status IN ('BOT', 'HUMAN', 'NEEDS_HUMAN')),
    last_author      VARCHAR(20)  CHECK (last_author IN ('CUSTOMER', 'BOT', 'ADMIN')),
    last_message_at  TIMESTAMPTZ,
    created_at       TIMESTAMPTZ  NOT NULL,
    version          BIGINT       NOT NULL DEFAULT 0
);
CREATE INDEX idx_support_conversations_inbox ON support_conversations (status, last_message_at DESC);

CREATE TABLE support_messages (
    id               UUID PRIMARY KEY,
    conversation_id  UUID          NOT NULL REFERENCES support_conversations (id) ON DELETE CASCADE,
    author           VARCHAR(20)   NOT NULL CHECK (author IN ('CUSTOMER', 'BOT', 'ADMIN')),
    admin_id         UUID REFERENCES users (id),     -- who answered, for ADMIN messages
    text             VARCHAR(2000) NOT NULL,         -- customers: max 1000 (checked in the API)
    created_at       TIMESTAMPTZ   NOT NULL
);
CREATE INDEX idx_support_messages_conversation ON support_messages (conversation_id, created_at);

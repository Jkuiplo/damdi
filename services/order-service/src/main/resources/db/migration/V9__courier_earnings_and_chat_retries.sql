-- Existing orders retain the original delivery fee as earnings.
ALTER TABLE orders ADD COLUMN courier_earnings_minor BIGINT CHECK (courier_earnings_minor >= 0);

ALTER TABLE support_messages ADD COLUMN request_id UUID;
CREATE UNIQUE INDEX support_message_request ON support_messages(conversation_id, request_id)
    WHERE request_id IS NOT NULL;

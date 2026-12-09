-- Phase 4: checkout. Structured delivery address, contact phone and payment method.
-- All address/phone columns are nullable: orders placed before this phase (and by older
-- clients) only have dropoff_address. dropoff_address stays the one-line address everyone reads.
ALTER TABLE orders
    ADD COLUMN address_street    VARCHAR(120),
    ADD COLUMN address_building  VARCHAR(20),
    ADD COLUMN address_apartment VARCHAR(10),
    ADD COLUMN address_entrance  VARCHAR(10),
    ADD COLUMN address_floor     VARCHAR(10),
    ADD COLUMN address_intercom  VARCHAR(20),
    ADD COLUMN contact_phone     VARCHAR(30),
    -- No real payments: CARD is a demo "paid online". Existing orders become cash orders.
    -- There is no payment status column; it follows from method + order status (Order.paymentStatus).
    ADD COLUMN payment_method    VARCHAR(10) NOT NULL DEFAULT 'CASH',
    ADD CONSTRAINT chk_orders_payment_method CHECK (payment_method IN ('CASH', 'CARD'));

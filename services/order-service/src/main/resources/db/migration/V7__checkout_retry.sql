ALTER TABLE orders ADD COLUMN checkout_id uuid, ADD COLUMN checkout_hash varchar(64);
CREATE UNIQUE INDEX orders_customer_checkout ON orders (customer_id, checkout_id) WHERE checkout_id IS NOT NULL;

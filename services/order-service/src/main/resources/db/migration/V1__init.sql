-- order-service schema: identity (users) + orders.
-- Ids of other services' records (restaurant, courier, menu item) are plain UUIDs:
-- there are no foreign keys across services, each service owns its own data.

CREATE TABLE users (
    id             UUID PRIMARY KEY,
    email          VARCHAR(200) NOT NULL,
    password_hash  VARCHAR(100) NOT NULL,          -- BCrypt
    full_name      VARCHAR(120) NOT NULL,
    phone          VARCHAR(30),
    role           VARCHAR(30)  NOT NULL,
    restaurant_id  UUID,                           -- restaurant staff and owners
    courier_id     UUID,                           -- couriers (profile lives in courier-service)
    enabled        BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_users_role CHECK (role IN
        ('CUSTOMER', 'RESTAURANT_STAFF', 'RESTAURANT_OWNER', 'COURIER', 'ADMIN'))
);
-- emails are stored lower-cased by the application, so a plain unique index is enough
CREATE UNIQUE INDEX ux_users_email ON users (email);

CREATE TABLE orders (
    id                  UUID PRIMARY KEY,
    customer_id         UUID             NOT NULL,
    restaurant_id       UUID             NOT NULL,
    -- snapshot of restaurant data at order time (restaurant may change later)
    restaurant_name     VARCHAR(120)     NOT NULL,
    restaurant_address  VARCHAR(300)     NOT NULL,
    pickup_lat          DOUBLE PRECISION NOT NULL,
    pickup_lng          DOUBLE PRECISION NOT NULL,
    dropoff_address     VARCHAR(300)     NOT NULL,
    dropoff_lat         DOUBLE PRECISION NOT NULL,
    dropoff_lng         DOUBLE PRECISION NOT NULL,
    comment             VARCHAR(500),
    courier_id          UUID,
    status              VARCHAR(20)      NOT NULL,
    items_total_minor   BIGINT           NOT NULL,
    delivery_fee_minor  BIGINT           NOT NULL,
    total_minor         BIGINT           NOT NULL,
    prep_minutes        INTEGER          NOT NULL,
    created_at          TIMESTAMPTZ      NOT NULL,
    updated_at          TIMESTAMPTZ      NOT NULL,
    version             BIGINT           NOT NULL DEFAULT 0,   -- optimistic locking
    CONSTRAINT chk_orders_status CHECK (status IN
        ('CREATED', 'ACCEPTED', 'PREPARING', 'READY', 'PICKED_UP', 'DELIVERED', 'CANCELLED'))
);
CREATE INDEX idx_orders_customer ON orders (customer_id, created_at DESC);
CREATE INDEX idx_orders_restaurant ON orders (restaurant_id, created_at DESC);
CREATE INDEX idx_orders_courier ON orders (courier_id);
CREATE INDEX idx_orders_status ON orders (status);

CREATE TABLE order_items (
    id                UUID PRIMARY KEY,
    order_id          UUID         NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    menu_item_id      UUID         NOT NULL,
    name              VARCHAR(120) NOT NULL,   -- snapshot
    unit_price_minor  BIGINT       NOT NULL,   -- snapshot
    quantity          INTEGER      NOT NULL CHECK (quantity > 0)
);
CREATE INDEX idx_order_items_order ON order_items (order_id);

-- Audit trail of every status change; drives the tracking timeline.
CREATE TABLE order_status_history (
    id            UUID PRIMARY KEY,
    order_id      UUID         NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
    from_status   VARCHAR(20),
    to_status     VARCHAR(20)  NOT NULL,
    actor_id      VARCHAR(64)  NOT NULL,     -- user id, or service name for SERVICE calls
    actor_role    VARCHAR(30)  NOT NULL,
    reason        VARCHAR(500),
    forced        BOOLEAN      NOT NULL DEFAULT FALSE,   -- admin override
    changed_at    TIMESTAMPTZ  NOT NULL
);
CREATE INDEX idx_order_status_history_order ON order_status_history (order_id, changed_at);

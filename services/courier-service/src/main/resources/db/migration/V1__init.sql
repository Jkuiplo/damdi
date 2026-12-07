-- courier-service schema. order_id / customer_id / restaurant_id / user_id are ids
-- owned by other services: plain UUID columns, no cross-service foreign keys.

CREATE TABLE couriers (
    id          UUID PRIMARY KEY,
    user_id     UUID         NOT NULL,          -- the login in order-service
    name        VARCHAR(120) NOT NULL,
    phone       VARCHAR(30),
    vehicle     VARCHAR(30)  NOT NULL DEFAULT 'BICYCLE',
    active      BOOLEAN      NOT NULL DEFAULT TRUE,   -- admin can deactivate
    available   BOOLEAN      NOT NULL DEFAULT FALSE,  -- courier's own "on shift" switch
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX ux_couriers_user ON couriers (user_id);

-- Only the latest position per courier (overwritten every few seconds).
CREATE TABLE courier_locations (
    courier_id  UUID PRIMARY KEY REFERENCES couriers (id) ON DELETE CASCADE,
    lat         DOUBLE PRECISION NOT NULL,
    lng         DOUBLE PRECISION NOT NULL,
    heading     DOUBLE PRECISION,
    updated_at  TIMESTAMPTZ      NOT NULL
);

-- Which courier delivers which order, plus the data needed for tracking without
-- calling order-service on every poll.
CREATE TABLE assignments (
    id             UUID PRIMARY KEY,
    order_id       UUID             NOT NULL,
    courier_id     UUID             NOT NULL REFERENCES couriers (id),
    customer_id    UUID             NOT NULL,
    restaurant_id  UUID             NOT NULL,
    pickup_lat     DOUBLE PRECISION NOT NULL,
    pickup_lng     DOUBLE PRECISION NOT NULL,
    dropoff_lat    DOUBLE PRECISION NOT NULL,
    dropoff_lng    DOUBLE PRECISION NOT NULL,
    assigned_at    TIMESTAMPTZ      NOT NULL
);
CREATE UNIQUE INDEX ux_assignments_order ON assignments (order_id);  -- one courier per order
CREATE INDEX idx_assignments_courier ON assignments (courier_id, assigned_at DESC);

CREATE TABLE delivery_photos (
    id           UUID PRIMARY KEY,
    order_id     UUID          NOT NULL,
    courier_id   UUID          NOT NULL REFERENCES couriers (id),
    object_key   VARCHAR(300)  NOT NULL,    -- key in the raw-uploads bucket
    status       VARCHAR(20)   NOT NULL,    -- PENDING | VERIFIED | REJECTED
    confidence   DOUBLE PRECISION,
    reason       VARCHAR(500),
    result_key   VARCHAR(300),              -- verification result JSON in processed-data
    created_at   TIMESTAMPTZ   NOT NULL,
    verified_at  TIMESTAMPTZ,
    CONSTRAINT chk_delivery_photos_status CHECK (status IN ('PENDING', 'VERIFIED', 'REJECTED'))
);
CREATE UNIQUE INDEX ux_delivery_photos_key ON delivery_photos (object_key);
CREATE INDEX idx_delivery_photos_order ON delivery_photos (order_id, created_at DESC);

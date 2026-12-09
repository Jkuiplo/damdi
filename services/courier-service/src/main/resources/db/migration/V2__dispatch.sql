-- Phase 5: offering orders to couriers (auto-assignment), giving orders back, admin reassign.

-- An order may now have several assignments over time (given back, reassigned), but only one
-- current one: released_at IS NULL. finished_at = delivered (the courier is free again).
DROP INDEX ux_assignments_order;
ALTER TABLE assignments
    ADD COLUMN released_at    TIMESTAMPTZ,
    ADD COLUMN release_reason VARCHAR(20),
    ADD COLUMN finished_at    TIMESTAMPTZ,
    ADD CONSTRAINT chk_assignments_release_reason
        CHECK (release_reason IN ('GIVEN_BACK', 'REASSIGNED', 'CANCELLED'));
CREATE UNIQUE INDEX ux_assignments_current_order ON assignments (order_id) WHERE released_at IS NULL;
CREATE INDEX idx_assignments_order ON assignments (order_id, assigned_at DESC);
-- Before this phase nothing recorded the end of a delivery. Treat older assignments as finished,
-- so no courier looks busy forever (an order in progress during the upgrade is not blocked by it).
UPDATE assignments SET finished_at = assigned_at;

-- One row per order that courier-service was told about (by order-service, when cooking starts).
-- Holds what an offer shows, so offering never calls order-service.
CREATE TABLE dispatches (
    order_id              UUID PRIMARY KEY,
    status                VARCHAR(20)      NOT NULL,
    restaurant_id         UUID             NOT NULL,
    customer_id           UUID             NOT NULL,
    restaurant_name       VARCHAR(120)     NOT NULL,
    restaurant_address    VARCHAR(300)     NOT NULL,
    pickup_lat            DOUBLE PRECISION NOT NULL,
    pickup_lng            DOUBLE PRECISION NOT NULL,
    dropoff_address       VARCHAR(300)     NOT NULL,
    dropoff_lat           DOUBLE PRECISION NOT NULL,
    dropoff_lng           DOUBLE PRECISION NOT NULL,
    cash_to_collect_minor BIGINT           NOT NULL,
    created_at            TIMESTAMPTZ      NOT NULL,
    updated_at            TIMESTAMPTZ      NOT NULL,
    -- WAITING: known, offers start later (trigger READY) | OFFERING | ASSIGNED |
    -- NOBODY_ACCEPTED: everyone declined or let it expire (admin alert) | CLOSED: cancelled/delivered
    CONSTRAINT chk_dispatches_status
        CHECK (status IN ('WAITING', 'OFFERING', 'ASSIGNED', 'NOBODY_ACCEPTED', 'CLOSED'))
);
CREATE INDEX idx_dispatches_status ON dispatches (status);

-- "Courier X, do you take order Y? You have until expires_at."
CREATE TABLE offers (
    id           UUID PRIMARY KEY,
    order_id     UUID             NOT NULL REFERENCES dispatches (order_id),
    courier_id   UUID             NOT NULL REFERENCES couriers (id),
    status       VARCHAR(20)      NOT NULL,
    distance_km  DOUBLE PRECISION NOT NULL,   -- courier -> restaurant when offered
    created_at   TIMESTAMPTZ      NOT NULL,
    expires_at   TIMESTAMPTZ      NOT NULL,
    answered_at  TIMESTAMPTZ,
    CONSTRAINT chk_offers_status CHECK (status IN ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'WITHDRAWN'))
);
-- At most one open offer per order, and one per courier (a courier never sees two at once).
-- Two replicas offering at the same moment cannot break this: the database refuses the second row.
CREATE UNIQUE INDEX ux_offers_pending_order ON offers (order_id) WHERE status = 'PENDING';
CREATE UNIQUE INDEX ux_offers_pending_courier ON offers (courier_id) WHERE status = 'PENDING';
CREATE INDEX idx_offers_order ON offers (order_id, created_at);

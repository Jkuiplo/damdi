-- Phase 7: "Add your restaurant" requests from the public landing page.
CREATE TABLE partner_requests (
    id               UUID PRIMARY KEY,
    name             VARCHAR(100)  NOT NULL,
    restaurant_name  VARCHAR(120)  NOT NULL,
    contact          VARCHAR(120)  NOT NULL,     -- a phone number or an email address
    message          VARCHAR(1000),
    status           VARCHAR(20)   NOT NULL DEFAULT 'NEW'
                     CHECK (status IN ('NEW', 'CONTACTED', 'CREATED', 'REJECTED')),
    note             VARCHAR(500),               -- admin's own note, never shown to the sender
    restaurant_id    UUID,                       -- restaurant-service id, once CREATED (no FK: other database)
    handled_by       UUID REFERENCES users (id),
    ip_hash          VARCHAR(64),                -- keyed hash of the sender's IP, for the rate limit only
    created_at       TIMESTAMPTZ   NOT NULL,
    updated_at       TIMESTAMPTZ   NOT NULL,
    version          BIGINT        NOT NULL DEFAULT 0,
    CHECK ((status = 'CREATED') = (restaurant_id IS NOT NULL))
);
CREATE INDEX idx_partner_requests_status ON partner_requests (status, created_at DESC);
CREATE INDEX idx_partner_requests_ip ON partner_requests (ip_hash, created_at);

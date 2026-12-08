-- Phase 2: restaurant management. Additions only; V1 stays as it is.

-- Contact phone, a manual pause ("closed right now") and when the details last changed.
-- accepting_orders is separate from active: active = admin's "on the platform at all",
-- accepting_orders = the owner's pause button.
ALTER TABLE restaurants
    ADD COLUMN phone            VARCHAR(30),
    ADD COLUMN accepting_orders BOOLEAN     NOT NULL DEFAULT TRUE,
    ADD COLUMN updated_at       TIMESTAMPTZ;

-- One row per open weekday (1 = Monday ... 7 = Sunday, ISO). A missing day = closed that day;
-- no rows at all = no fixed hours (always open). closes_at <= opens_at means the restaurant
-- closes after midnight (18:00-02:00); 00:00-00:00 means open the whole day.
CREATE TABLE opening_hours (
    restaurant_id  UUID      NOT NULL REFERENCES restaurants (id) ON DELETE CASCADE,
    day_of_week    SMALLINT  NOT NULL CHECK (day_of_week BETWEEN 1 AND 7),
    opens_at       TIME      NOT NULL,
    closes_at      TIME      NOT NULL,
    PRIMARY KEY (restaurant_id, day_of_week)
);

-- Who changed what in restaurants and menus. Same rules as order-service's audit_log:
-- append-only, written in the same transaction as the change, no personal data.
CREATE TABLE audit_log (
    id             UUID PRIMARY KEY,
    at             TIMESTAMPTZ  NOT NULL,
    actor_id       UUID,                      -- NULL = the system
    actor_role     VARCHAR(30)  NOT NULL,     -- role at the time, or SYSTEM
    action         VARCHAR(50)  NOT NULL,     -- e.g. ITEM_UPDATED, RESTAURANT_PAUSED
    target_type    VARCHAR(30)  NOT NULL,     -- RESTAURANT | CATEGORY | MENU_ITEM
    target_id      UUID         NOT NULL,
    restaurant_id  UUID         NOT NULL,     -- for "everything that happened to this restaurant"
    details        JSONB        NOT NULL DEFAULT '{}'
);
CREATE INDEX idx_audit_at         ON audit_log (at DESC);
CREATE INDEX idx_audit_target     ON audit_log (target_type, target_id, at DESC);
CREATE INDEX idx_audit_restaurant ON audit_log (restaurant_id, at DESC);
CREATE INDEX idx_audit_actor      ON audit_log (actor_id, at DESC);

CREATE FUNCTION audit_log_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_log is append-only';
END;
$$;
CREATE TRIGGER audit_log_no_update_or_delete
    BEFORE UPDATE OR DELETE ON audit_log
    FOR EACH ROW EXECUTE FUNCTION audit_log_is_append_only();

-- Copy of users.token_version from order-service, kept only for users who can change
-- something here (admins, owners, staff). order-service pushes it when it goes up (block,
-- password change or reset, moved to another restaurant); tokens with a lower "ver" are refused.
-- A user without a row has never been revoked: every token is fine.
CREATE TABLE user_token_versions (
    user_id     UUID PRIMARY KEY,
    version     INTEGER      NOT NULL,
    updated_at  TIMESTAMPTZ  NOT NULL
);

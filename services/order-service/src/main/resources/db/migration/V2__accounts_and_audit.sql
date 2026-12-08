-- Phase 1: accounts and admin basics. Only additions; every new column has a default,
-- so existing rows and tokens stay valid.

ALTER TABLE users
    -- Raised on block, password change and password reset. Tokens carry the version they
    -- were issued with ("ver" claim); order-service refuses tokens with an older one.
    ADD COLUMN token_version        INTEGER     NOT NULL DEFAULT 0,
    -- Set by an admin password reset: the user must choose a new password first.
    ADD COLUMN must_change_password BOOLEAN     NOT NULL DEFAULT FALSE,
    -- Wrong passwords in a row; reaching the limit sets locked_until (per-account lock).
    ADD COLUMN failed_logins        INTEGER     NOT NULL DEFAULT 0,
    ADD COLUMN locked_until         TIMESTAMPTZ,
    ADD COLUMN password_changed_at  TIMESTAMPTZ,
    ADD COLUMN updated_at           TIMESTAMPTZ;

-- Who did what, when. Append-only: written in the same transaction as the change itself.
-- details holds ids, field names and statuses only: no names, emails, phones or addresses.
CREATE TABLE audit_log (
    id           UUID PRIMARY KEY,
    at           TIMESTAMPTZ  NOT NULL,
    actor_id     UUID,                      -- NULL = the system (e.g. an automatic account lock)
    actor_role   VARCHAR(30)  NOT NULL,     -- role at the time, or SYSTEM
    action       VARCHAR(50)  NOT NULL,     -- e.g. USER_BLOCKED, ORDER_FORCE_STATUS
    target_type  VARCHAR(30)  NOT NULL,     -- USER | ORDER
    target_id    UUID         NOT NULL,
    details      JSONB        NOT NULL DEFAULT '{}'
);
CREATE INDEX idx_audit_at     ON audit_log (at DESC);
CREATE INDEX idx_audit_target ON audit_log (target_type, target_id, at DESC);
CREATE INDEX idx_audit_actor  ON audit_log (actor_id, at DESC);

-- Even the service's own database user cannot rewrite history.
CREATE FUNCTION audit_log_is_append_only() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'audit_log is append-only';
END;
$$;
CREATE TRIGGER audit_log_no_update_or_delete
    BEFORE UPDATE OR DELETE ON audit_log
    FOR EACH ROW EXECUTE FUNCTION audit_log_is_append_only();

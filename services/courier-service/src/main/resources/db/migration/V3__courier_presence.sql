ALTER TABLE couriers ADD COLUMN last_seen_at timestamptz NOT NULL DEFAULT now();

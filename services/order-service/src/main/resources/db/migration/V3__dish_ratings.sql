-- 1-5 stars per dish per delivered order, by the order's customer. Final: no updates or deletes
-- in the app, so a dish's count only grows (restaurant-service relies on that).
-- restaurant_id is copied for per-restaurant questions later; no personal data besides the
-- customer id, and only totals ever leave this service.
CREATE TABLE dish_ratings (
    order_id      UUID        NOT NULL REFERENCES orders (id),
    menu_item_id  UUID        NOT NULL,
    customer_id   UUID        NOT NULL,
    restaurant_id UUID        NOT NULL,
    stars         SMALLINT    NOT NULL CHECK (stars BETWEEN 1 AND 5),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (order_id, menu_item_id)
);
CREATE INDEX dish_ratings_menu_item_idx ON dish_ratings (menu_item_id);

-- Dish details: nutrition per portion (all optional, whole numbers as on a menu label) and the
-- dish's rating. Additions only.
ALTER TABLE menu_items
    ADD COLUMN weight_grams INTEGER CHECK (weight_grams BETWEEN 1 AND 5000),
    ADD COLUMN kcal         INTEGER CHECK (kcal BETWEEN 0 AND 5000),
    ADD COLUMN protein_g    INTEGER CHECK (protein_g BETWEEN 0 AND 1000),
    ADD COLUMN fat_g        INTEGER CHECK (fat_g BETWEEN 0 AND 1000),
    ADD COLUMN carbs_g      INTEGER CHECK (carbs_g BETWEEN 0 AND 1000),
    -- Ratings themselves live in order-service (a rating belongs to a delivered order); it sends
    -- the totals here after every new rating, so the public menu needs no call to order-service.
    ADD COLUMN rating_count   INTEGER       NOT NULL DEFAULT 0,
    ADD COLUMN rating_average NUMERIC(3, 2);

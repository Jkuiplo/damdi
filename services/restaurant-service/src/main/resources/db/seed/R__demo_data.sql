-- Demo data for the dev profile only (see application-dev.yml).
-- Repeatable migration: Flyway re-runs it when this file changes, so every
-- insert is idempotent (ON CONFLICT DO NOTHING). Ids are fixed because other
-- services' seeds refer to them (e.g. the restaurant owner user in order-service).
-- Prices are in tiyn: 250000 = 2 500 ₸.

INSERT INTO restaurants (id, name, description, cuisine, address, lat, lng, avg_prep_minutes) VALUES
 ('11111111-0000-4000-8000-000000000001', 'Tandyr & Co',    'Samsa and flatbread straight from the clay oven.', 'Central Asian', 'Kenesary St 40, Astana',      51.1676, 71.4235, 15),
 ('11111111-0000-4000-8000-000000000002', 'Plov Republic',  'Slow-cooked plov, lagman and manty.',              'Central Asian', 'Respublika Ave 13, Astana',   51.1680, 71.4345, 20),
 ('11111111-0000-4000-8000-000000000003', 'Green Bowl',     'Salads, bowls and fresh juices.',                  'Healthy',       'Kabanbay Batyr Ave 11, Astana', 51.1239, 71.4296, 10),
 ('11111111-0000-4000-8000-000000000004', 'Sakura Roll',    'Rolls, ramen and poke.',                           'Japanese',      'Dostyk St 5, Astana',         51.1278, 71.4385, 25),
 ('11111111-0000-4000-8000-000000000005', 'Burger Lab',     'Smash burgers and hand-cut fries.',                'Burgers',       'Turan Ave 24, Astana',        51.1355, 71.4110, 15)
ON CONFLICT (id) DO NOTHING;

INSERT INTO menu_categories (id, restaurant_id, name, position) VALUES
 ('22222222-0000-4000-8000-000000000011', '11111111-0000-4000-8000-000000000001', 'Samsa',    1),
 ('22222222-0000-4000-8000-000000000012', '11111111-0000-4000-8000-000000000001', 'Drinks',   2),
 ('22222222-0000-4000-8000-000000000021', '11111111-0000-4000-8000-000000000002', 'Mains',    1),
 ('22222222-0000-4000-8000-000000000022', '11111111-0000-4000-8000-000000000002', 'Salads',   2),
 ('22222222-0000-4000-8000-000000000031', '11111111-0000-4000-8000-000000000003', 'Bowls',    1),
 ('22222222-0000-4000-8000-000000000032', '11111111-0000-4000-8000-000000000003', 'Juices',   2),
 ('22222222-0000-4000-8000-000000000041', '11111111-0000-4000-8000-000000000004', 'Rolls',    1),
 ('22222222-0000-4000-8000-000000000042', '11111111-0000-4000-8000-000000000004', 'Hot',      2),
 ('22222222-0000-4000-8000-000000000051', '11111111-0000-4000-8000-000000000005', 'Burgers',  1),
 ('22222222-0000-4000-8000-000000000052', '11111111-0000-4000-8000-000000000005', 'Sides',    2)
ON CONFLICT (id) DO NOTHING;

INSERT INTO menu_items (id, restaurant_id, category_id, name, description, price_minor) VALUES
 ('33333333-0000-4000-8000-000000000101', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000011', 'Beef samsa',        'Flaky dough, minced beef, onion.',  90000),
 ('33333333-0000-4000-8000-000000000102', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000011', 'Chicken samsa',     'Chicken thigh and pepper.',         85000),
 ('33333333-0000-4000-8000-000000000103', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000011', 'Pumpkin samsa',     'Sweet pumpkin, vegetarian.',        75000),
 ('33333333-0000-4000-8000-000000000104', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000012', 'Ayran 0.5 l',       'Cold salted yogurt drink.',         60000),
 ('33333333-0000-4000-8000-000000000105', '11111111-0000-4000-8000-000000000001', '22222222-0000-4000-8000-000000000012', 'Black tea pot',     'With lemon and sugar.',             80000),
 ('33333333-0000-4000-8000-000000000201', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000021', 'Wedding plov',      'Rice, lamb, carrots, chickpeas.',  320000),
 ('33333333-0000-4000-8000-000000000202', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000021', 'Lagman',            'Hand-pulled noodles, beef, veg.',  280000),
 ('33333333-0000-4000-8000-000000000203', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000021', 'Manty (5 pcs)',     'Steamed dumplings with lamb.',     260000),
 ('33333333-0000-4000-8000-000000000204', '11111111-0000-4000-8000-000000000002', '22222222-0000-4000-8000-000000000022', 'Achichuk',          'Tomato and onion salad.',           90000),
 ('33333333-0000-4000-8000-000000000301', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000031', 'Chicken quinoa bowl','Quinoa, chicken, avocado.',        310000),
 ('33333333-0000-4000-8000-000000000302', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000031', 'Falafel bowl',      'Falafel, hummus, greens.',         270000),
 ('33333333-0000-4000-8000-000000000303', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000032', 'Green detox juice', 'Apple, celery, spinach.',          150000),
 ('33333333-0000-4000-8000-000000000304', '11111111-0000-4000-8000-000000000003', '22222222-0000-4000-8000-000000000032', 'Orange juice',      'Freshly squeezed.',                130000),
 ('33333333-0000-4000-8000-000000000401', '11111111-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000041', 'Philadelphia roll', 'Salmon, cream cheese, cucumber.',  390000),
 ('33333333-0000-4000-8000-000000000402', '11111111-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000041', 'California roll',   'Crab, avocado, tobiko.',           340000),
 ('33333333-0000-4000-8000-000000000403', '11111111-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000042', 'Chicken ramen',     'Rich broth, egg, noodles.',        290000),
 ('33333333-0000-4000-8000-000000000404', '11111111-0000-4000-8000-000000000004', '22222222-0000-4000-8000-000000000042', 'Salmon poke',       'Rice, salmon, edamame, mango.',    360000),
 ('33333333-0000-4000-8000-000000000501', '11111111-0000-4000-8000-000000000005', '22222222-0000-4000-8000-000000000051', 'Classic smash',     'Double patty, cheddar, pickles.',  290000),
 ('33333333-0000-4000-8000-000000000502', '11111111-0000-4000-8000-000000000005', '22222222-0000-4000-8000-000000000051', 'Spicy chicken',     'Crispy chicken, jalapeño mayo.',   270000),
 ('33333333-0000-4000-8000-000000000503', '11111111-0000-4000-8000-000000000005', '22222222-0000-4000-8000-000000000052', 'Fries',             'Hand-cut, sea salt.',               90000),
 ('33333333-0000-4000-8000-000000000504', '11111111-0000-4000-8000-000000000005', '22222222-0000-4000-8000-000000000052', 'Cola 0.5 l',        'Chilled.',                          60000)
ON CONFLICT (id) DO NOTHING;

-- Phase 2: phones, opening hours, a paused restaurant, a few audit entries.
-- Tandyr & Co and Plov Republic are open at any hour (the automated tests order there, at any
-- time of day): Tandyr has no fixed hours, Plov is open 24 hours every day.
UPDATE restaurants SET phone = '+7 7172 40 40 01' WHERE id = '11111111-0000-4000-8000-000000000001' AND phone IS NULL;
UPDATE restaurants SET phone = '+7 7172 40 40 02' WHERE id = '11111111-0000-4000-8000-000000000002' AND phone IS NULL;
UPDATE restaurants SET phone = '+7 7172 40 40 03' WHERE id = '11111111-0000-4000-8000-000000000003' AND phone IS NULL;
UPDATE restaurants SET phone = '+7 7172 40 40 04' WHERE id = '11111111-0000-4000-8000-000000000004' AND phone IS NULL;
UPDATE restaurants SET phone = '+7 7172 40 40 05' WHERE id = '11111111-0000-4000-8000-000000000005' AND phone IS NULL;

-- Green Bowl is paused by its owner, so "closed" can be seen at any time of day.
-- (updated_at IS NULL: only until someone changes the restaurant by hand)
UPDATE restaurants SET accepting_orders = FALSE
 WHERE id = '11111111-0000-4000-8000-000000000003' AND updated_at IS NULL;

INSERT INTO opening_hours (restaurant_id, day_of_week, opens_at, closes_at)
SELECT '11111111-0000-4000-8000-000000000002'::uuid, d, '00:00'::time, '00:00'::time FROM generate_series(1, 7) d   -- Plov: 24 hours
UNION ALL
SELECT '11111111-0000-4000-8000-000000000003'::uuid, d, '08:00'::time, '20:00'::time FROM generate_series(1, 7) d   -- Green Bowl
UNION ALL
SELECT '11111111-0000-4000-8000-000000000004'::uuid, d, '11:00'::time, '23:00'::time FROM generate_series(2, 7) d   -- Sakura: closed Mondays
UNION ALL
SELECT '11111111-0000-4000-8000-000000000005'::uuid, d, '12:00'::time, '03:00'::time FROM generate_series(1, 7) d   -- Burger Lab: late night
ON CONFLICT (restaurant_id, day_of_week) DO NOTHING;

-- actor ids are order-service's demo users: 55...04 = owner@ (Tandyr), 55...03 = staff@, 55...01 = admin@
INSERT INTO audit_log (id, at, actor_id, actor_role, action, target_type, target_id, restaurant_id, details) VALUES
 ('77777777-0000-4000-8000-000000000001', now() - interval '3 days', '55555555-0000-4000-8000-000000000001', 'ADMIN',
  'RESTAURANT_CREATED', 'RESTAURANT', '11111111-0000-4000-8000-000000000001', '11111111-0000-4000-8000-000000000001', '{}'),
 ('77777777-0000-4000-8000-000000000002', now() - interval '2 days', '55555555-0000-4000-8000-000000000004', 'RESTAURANT_OWNER',
  'ITEM_UPDATED', 'MENU_ITEM', '33333333-0000-4000-8000-000000000101', '11111111-0000-4000-8000-000000000001',
  '{"name": "Beef samsa", "fields": ["price"], "priceFrom": 85000, "priceTo": 90000}'),
 ('77777777-0000-4000-8000-000000000003', now() - interval '1 day', '55555555-0000-4000-8000-000000000003', 'RESTAURANT_STAFF',
  'ITEM_SOLD_OUT', 'MENU_ITEM', '33333333-0000-4000-8000-000000000103', '11111111-0000-4000-8000-000000000001',
  '{"name": "Pumpkin samsa"}'),
 ('77777777-0000-4000-8000-000000000004', now() - interval '20 hours', '55555555-0000-4000-8000-000000000003', 'RESTAURANT_STAFF',
  'ITEM_BACK_IN_STOCK', 'MENU_ITEM', '33333333-0000-4000-8000-000000000103', '11111111-0000-4000-8000-000000000001',
  '{"name": "Pumpkin samsa"}')
ON CONFLICT (id) DO NOTHING;

-- Phase 3: demo pictures (CC0, deploy/compose/seed-images/CREDITS.md), uploaded under seed/ by
-- minio-init.sh. Only rows without a picture get one. Dishes without a picture (e.g. Manty) show
-- the first-letter placeholder on purpose.
UPDATE restaurants SET image_key = 'seed/tandyr.jpg' WHERE id = '11111111-0000-4000-8000-000000000001' AND image_key IS NULL AND image_url IS NULL;
UPDATE restaurants SET image_key = 'seed/plov-republic.jpg' WHERE id = '11111111-0000-4000-8000-000000000002' AND image_key IS NULL AND image_url IS NULL;
UPDATE restaurants SET image_key = 'seed/green-bowl.jpg' WHERE id = '11111111-0000-4000-8000-000000000003' AND image_key IS NULL AND image_url IS NULL;
UPDATE restaurants SET image_key = 'seed/sakura-roll.jpg' WHERE id = '11111111-0000-4000-8000-000000000004' AND image_key IS NULL AND image_url IS NULL;
UPDATE restaurants SET image_key = 'seed/burger-lab.jpg' WHERE id = '11111111-0000-4000-8000-000000000005' AND image_key IS NULL AND image_url IS NULL;
UPDATE menu_items SET image_key = 'seed/beef-samsa.jpg' WHERE id = '33333333-0000-4000-8000-000000000101' AND image_key IS NULL AND image_url IS NULL;
UPDATE menu_items SET image_key = 'seed/wedding-plov.jpg' WHERE id = '33333333-0000-4000-8000-000000000201' AND image_key IS NULL AND image_url IS NULL;
UPDATE menu_items SET image_key = 'seed/orange-juice.jpg' WHERE id = '33333333-0000-4000-8000-000000000304' AND image_key IS NULL AND image_url IS NULL;
UPDATE menu_items SET image_key = 'seed/philadelphia-roll.jpg' WHERE id = '33333333-0000-4000-8000-000000000401' AND image_key IS NULL AND image_url IS NULL;
UPDATE menu_items SET image_key = 'seed/chicken-ramen.jpg' WHERE id = '33333333-0000-4000-8000-000000000403' AND image_key IS NULL AND image_url IS NULL;
UPDATE menu_items SET image_key = 'seed/classic-smash.jpg' WHERE id = '33333333-0000-4000-8000-000000000501' AND image_key IS NULL AND image_url IS NULL;
UPDATE menu_items SET image_key = 'seed/fries.jpg' WHERE id = '33333333-0000-4000-8000-000000000503' AND image_key IS NULL AND image_url IS NULL;

-- Dish details: nutrition per portion (approximate demo values) and rating totals. The totals
-- are the same as order-service's seeded dish_ratings (count, average per dish).
UPDATE menu_items SET weight_grams = 180, kcal = 520, protein_g = 18, fat_g = 30, carbs_g = 44 WHERE id = '33333333-0000-4000-8000-000000000101' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 170, kcal = 450, protein_g = 20, fat_g = 22, carbs_g = 42 WHERE id = '33333333-0000-4000-8000-000000000102' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 170, kcal = 380, protein_g = 7, fat_g = 18, carbs_g = 48 WHERE id = '33333333-0000-4000-8000-000000000103' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 500, kcal = 170, protein_g = 9, fat_g = 9, carbs_g = 13 WHERE id = '33333333-0000-4000-8000-000000000104' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 800, kcal = 10, protein_g = 0, fat_g = 0, carbs_g = 2 WHERE id = '33333333-0000-4000-8000-000000000105' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 400, kcal = 780, protein_g = 28, fat_g = 34, carbs_g = 90 WHERE id = '33333333-0000-4000-8000-000000000201' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 450, kcal = 620, protein_g = 30, fat_g = 20, carbs_g = 78 WHERE id = '33333333-0000-4000-8000-000000000202' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 300, kcal = 560, protein_g = 26, fat_g = 28, carbs_g = 48 WHERE id = '33333333-0000-4000-8000-000000000203' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 200, kcal = 70, protein_g = 2, fat_g = 4, carbs_g = 8 WHERE id = '33333333-0000-4000-8000-000000000204' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 350, kcal = 520, protein_g = 38, fat_g = 16, carbs_g = 52 WHERE id = '33333333-0000-4000-8000-000000000301' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 350, kcal = 560, protein_g = 18, fat_g = 24, carbs_g = 66 WHERE id = '33333333-0000-4000-8000-000000000302' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 300, kcal = 120, protein_g = 2, fat_g = 0, carbs_g = 26 WHERE id = '33333333-0000-4000-8000-000000000303' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 300, kcal = 135, protein_g = 2, fat_g = 0, carbs_g = 31 WHERE id = '33333333-0000-4000-8000-000000000304' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 240, kcal = 420, protein_g = 16, fat_g = 14, carbs_g = 56 WHERE id = '33333333-0000-4000-8000-000000000401' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 240, kcal = 380, protein_g = 10, fat_g = 14, carbs_g = 52 WHERE id = '33333333-0000-4000-8000-000000000402' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 500, kcal = 560, protein_g = 34, fat_g = 18, carbs_g = 62 WHERE id = '33333333-0000-4000-8000-000000000403' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 380, kcal = 540, protein_g = 30, fat_g = 20, carbs_g = 58 WHERE id = '33333333-0000-4000-8000-000000000404' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 260, kcal = 690, protein_g = 36, fat_g = 40, carbs_g = 42 WHERE id = '33333333-0000-4000-8000-000000000501' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 280, kcal = 650, protein_g = 32, fat_g = 32, carbs_g = 58 WHERE id = '33333333-0000-4000-8000-000000000502' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 150, kcal = 430, protein_g = 5, fat_g = 21, carbs_g = 55 WHERE id = '33333333-0000-4000-8000-000000000503' AND kcal IS NULL;
UPDATE menu_items SET weight_grams = 500, kcal = 210, protein_g = 0, fat_g = 0, carbs_g = 53 WHERE id = '33333333-0000-4000-8000-000000000504' AND kcal IS NULL;
UPDATE menu_items SET rating_count = 14, rating_average = 4.14 WHERE id = '33333333-0000-4000-8000-000000000101' AND rating_count = 0;
UPDATE menu_items SET rating_count = 14, rating_average = 4.43 WHERE id = '33333333-0000-4000-8000-000000000102' AND rating_count = 0;
UPDATE menu_items SET rating_count = 12, rating_average = 3.75 WHERE id = '33333333-0000-4000-8000-000000000103' AND rating_count = 0;
UPDATE menu_items SET rating_count = 12, rating_average = 4.00 WHERE id = '33333333-0000-4000-8000-000000000104' AND rating_count = 0;
UPDATE menu_items SET rating_count = 12, rating_average = 4.67 WHERE id = '33333333-0000-4000-8000-000000000201' AND rating_count = 0;
UPDATE menu_items SET rating_count = 12, rating_average = 4.17 WHERE id = '33333333-0000-4000-8000-000000000202' AND rating_count = 0;
UPDATE menu_items SET rating_count = 13, rating_average = 4.62 WHERE id = '33333333-0000-4000-8000-000000000203' AND rating_count = 0;
UPDATE menu_items SET rating_count = 13, rating_average = 4.46 WHERE id = '33333333-0000-4000-8000-000000000204' AND rating_count = 0;
UPDATE menu_items SET rating_count = 13, rating_average = 4.15 WHERE id = '33333333-0000-4000-8000-000000000301' AND rating_count = 0;
UPDATE menu_items SET rating_count = 13, rating_average = 4.69 WHERE id = '33333333-0000-4000-8000-000000000302' AND rating_count = 0;
UPDATE menu_items SET rating_count = 13, rating_average = 4.15 WHERE id = '33333333-0000-4000-8000-000000000303' AND rating_count = 0;
UPDATE menu_items SET rating_count = 13, rating_average = 4.69 WHERE id = '33333333-0000-4000-8000-000000000304' AND rating_count = 0;
UPDATE menu_items SET rating_count = 12, rating_average = 4.25 WHERE id = '33333333-0000-4000-8000-000000000401' AND rating_count = 0;
UPDATE menu_items SET rating_count = 13, rating_average = 4.31 WHERE id = '33333333-0000-4000-8000-000000000402' AND rating_count = 0;
UPDATE menu_items SET rating_count = 13, rating_average = 4.23 WHERE id = '33333333-0000-4000-8000-000000000403' AND rating_count = 0;
UPDATE menu_items SET rating_count = 12, rating_average = 3.83 WHERE id = '33333333-0000-4000-8000-000000000404' AND rating_count = 0;
UPDATE menu_items SET rating_count = 12, rating_average = 4.58 WHERE id = '33333333-0000-4000-8000-000000000501' AND rating_count = 0;
UPDATE menu_items SET rating_count = 12, rating_average = 4.33 WHERE id = '33333333-0000-4000-8000-000000000502' AND rating_count = 0;
UPDATE menu_items SET rating_count = 12, rating_average = 4.42 WHERE id = '33333333-0000-4000-8000-000000000503' AND rating_count = 0;
UPDATE menu_items SET rating_count = 13, rating_average = 4.15 WHERE id = '33333333-0000-4000-8000-000000000504' AND rating_count = 0;

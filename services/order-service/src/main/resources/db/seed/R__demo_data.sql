-- Demo data for the dev profile only (see application-dev.yml). Idempotent.
-- All demo users have the password "demo1234" (BCrypt hash below).
-- Fixed ids match the other services' seeds:
--   restaurants 11111111-...-01..05 (restaurant-service), couriers 44444444-...-01..03 (courier-service).
-- Every role exists twice (A/B) so tests can prove one tenant cannot see another's data.

INSERT INTO users (id, email, password_hash, full_name, phone, role, restaurant_id, courier_id) VALUES
 ('55555555-0000-4000-8000-000000000001', 'admin@damdi.kz',    '$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Platform Admin',   NULL,            'ADMIN',            NULL, NULL),
 ('55555555-0000-4000-8000-000000000002', 'customer@damdi.kz', '$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Aigerim Customer', '+77010000002',  'CUSTOMER',         NULL, NULL),
 ('55555555-0000-4000-8000-000000000003', 'staff@damdi.kz',    '$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Daniyar Staff',    NULL,            'RESTAURANT_STAFF', '11111111-0000-4000-8000-000000000001', NULL),
 ('55555555-0000-4000-8000-000000000004', 'owner@damdi.kz',    '$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Saule Owner',      NULL,            'RESTAURANT_OWNER', '11111111-0000-4000-8000-000000000001', NULL),
 ('55555555-0000-4000-8000-000000000005', 'courier@damdi.kz',  '$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Timur Courier',    '+77010000005',  'COURIER',          NULL, '44444444-0000-4000-8000-000000000001'),
 ('55555555-0000-4000-8000-000000000006', 'courier2@damdi.kz', '$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Asel Courier',     '+77010000006',  'COURIER',          NULL, '44444444-0000-4000-8000-000000000002'),
 ('55555555-0000-4000-8000-000000000007', 'staff2@damdi.kz',   '$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Nurlan Staff',     NULL,            'RESTAURANT_STAFF', '11111111-0000-4000-8000-000000000002', NULL),
 ('55555555-0000-4000-8000-000000000008', 'customer2@damdi.kz','$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Bauyrzhan Customer','+77010000008', 'CUSTOMER',         NULL, NULL),
 ('55555555-0000-4000-8000-000000000009', 'owner2@damdi.kz',   '$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Gulnara Owner',    NULL,            'RESTAURANT_OWNER', '11111111-0000-4000-8000-000000000002', NULL),
 ('55555555-0000-4000-8000-000000000010', 'courier3@damdi.kz', '$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Yerlan Courier',   '+77010000010',  'COURIER',          NULL, '44444444-0000-4000-8000-000000000003')
ON CONFLICT (id) DO NOTHING;

-- Account states for trying phase 1 by hand (same password, demo1234):
--   blocked@   is blocked: login says so (403) once the password is right.
--   newstaff@  was given a "temporary password" by the admin: after login the app shows only
--              the "set a new password" screen.
INSERT INTO users (id, email, password_hash, full_name, phone, role, restaurant_id, courier_id,
                   enabled, must_change_password, token_version) VALUES
 ('55555555-0000-4000-8000-000000000011', 'blocked@damdi.kz',  '$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Blocked Customer', NULL, 'CUSTOMER',         NULL, NULL, FALSE, FALSE, 1),
 ('55555555-0000-4000-8000-000000000012', 'newstaff@damdi.kz', '$2a$10$HV6bVgXfhIqLRrFwaCjjWeHrnJDw3yOaXRVqeAF7W04KRp3BlViTC', 'Aruzhan Staff',    NULL, 'RESTAURANT_STAFF', '11111111-0000-4000-8000-000000000001', NULL, TRUE, TRUE, 1)
ON CONFLICT (id) DO NOTHING;

-- What the admin did to them, so the audit log page is not empty. (Inserting is allowed;
-- the table refuses UPDATE and DELETE.)
INSERT INTO audit_log (id, at, actor_id, actor_role, action, target_type, target_id, details) VALUES
 ('66666666-0000-4000-8000-000000000001', now() - interval '3 days',  '55555555-0000-4000-8000-000000000001', 'ADMIN', 'USER_CREATED',   'USER', '55555555-0000-4000-8000-000000000011', '{"role":"CUSTOMER"}'),
 ('66666666-0000-4000-8000-000000000002', now() - interval '2 days',  '55555555-0000-4000-8000-000000000001', 'ADMIN', 'USER_BLOCKED',   'USER', '55555555-0000-4000-8000-000000000011', '{}'),
 ('66666666-0000-4000-8000-000000000003', now() - interval '1 day',   '55555555-0000-4000-8000-000000000001', 'ADMIN', 'USER_CREATED',   'USER', '55555555-0000-4000-8000-000000000012', '{"role":"RESTAURANT_STAFF","restaurantId":"11111111-0000-4000-8000-000000000001"}'),
 ('66666666-0000-4000-8000-000000000004', now() - interval '1 day' + interval '1 minute', '55555555-0000-4000-8000-000000000001', 'ADMIN', 'PASSWORD_RESET', 'USER', '55555555-0000-4000-8000-000000000012', '{}')
ON CONFLICT (id) DO NOTHING;

-- ---------------------------------------------------------------------------
-- ~30 days of finished orders so the owner/admin charts are not empty.
-- Generated deterministically: ids are md5 hashes of a counter, so re-running
-- this script inserts nothing new (ON CONFLICT DO NOTHING).
-- ---------------------------------------------------------------------------

CREATE TEMP TABLE seed_restaurant (idx INT, id UUID, name TEXT, address TEXT, lat FLOAT8, lng FLOAT8) ON COMMIT DROP;
INSERT INTO seed_restaurant VALUES
 (0, '11111111-0000-4000-8000-000000000001', 'Tandyr & Co',   'Kenesary St 40, Astana', 51.1676, 71.4235),
 (1, '11111111-0000-4000-8000-000000000002', 'Plov Republic', 'Respublika Ave 13, Astana', 51.1680, 71.4345),
 (2, '11111111-0000-4000-8000-000000000003', 'Green Bowl',    'Kabanbay Batyr Ave 11, Astana', 51.1239, 71.4296),
 (3, '11111111-0000-4000-8000-000000000004', 'Sakura Roll',   'Dostyk St 5, Astana', 51.1278, 71.4385),
 (4, '11111111-0000-4000-8000-000000000005', 'Burger Lab',    'Turan Ave 24, Astana', 51.1355, 71.4110);

CREATE TEMP TABLE seed_item (r_idx INT, k INT, id UUID, name TEXT, price BIGINT) ON COMMIT DROP;
INSERT INTO seed_item VALUES
 (0, 0, '33333333-0000-4000-8000-000000000101', 'Beef samsa',          90000),
 (0, 1, '33333333-0000-4000-8000-000000000102', 'Chicken samsa',       85000),
 (0, 2, '33333333-0000-4000-8000-000000000103', 'Pumpkin samsa',       75000),
 (0, 3, '33333333-0000-4000-8000-000000000104', 'Ayran 0.5 l',         60000),
 (1, 0, '33333333-0000-4000-8000-000000000201', 'Wedding plov',       320000),
 (1, 1, '33333333-0000-4000-8000-000000000202', 'Lagman',             280000),
 (1, 2, '33333333-0000-4000-8000-000000000203', 'Manty (5 pcs)',      260000),
 (1, 3, '33333333-0000-4000-8000-000000000204', 'Achichuk',            90000),
 (2, 0, '33333333-0000-4000-8000-000000000301', 'Chicken quinoa bowl',310000),
 (2, 1, '33333333-0000-4000-8000-000000000302', 'Falafel bowl',       270000),
 (2, 2, '33333333-0000-4000-8000-000000000303', 'Green detox juice',  150000),
 (2, 3, '33333333-0000-4000-8000-000000000304', 'Orange juice',       130000),
 (3, 0, '33333333-0000-4000-8000-000000000401', 'Philadelphia roll',  390000),
 (3, 1, '33333333-0000-4000-8000-000000000402', 'California roll',    340000),
 (3, 2, '33333333-0000-4000-8000-000000000403', 'Chicken ramen',      290000),
 (3, 3, '33333333-0000-4000-8000-000000000404', 'Salmon poke',        360000),
 (4, 0, '33333333-0000-4000-8000-000000000501', 'Classic smash',      290000),
 (4, 1, '33333333-0000-4000-8000-000000000502', 'Spicy chicken',      270000),
 (4, 2, '33333333-0000-4000-8000-000000000503', 'Fries',               90000),
 (4, 3, '33333333-0000-4000-8000-000000000504', 'Cola 0.5 l',          60000);

-- n = 1..240 going back in time. The gap between orders is a pseudo-random 1-5 hours
-- (from md5, so still deterministic): ~3 h on average, but busy and quiet days differ.
-- Every 13th order was cancelled; every 40th belongs to the demo customer.
CREATE TEMP TABLE seed_order ON COMMIT DROP AS
SELECT n,
       md5('seed-order-' || n)::uuid                                    AS id,
       n % 5                                                            AS r_idx,
       CASE WHEN n % 40 = 0 THEN '55555555-0000-4000-8000-000000000002'::uuid
            ELSE md5('seed-customer-' || (n % 25))::uuid END            AS customer_id,
       CASE WHEN n % 13 = 0 THEN 'CANCELLED' ELSE 'DELIVERED' END       AS status,
       CASE WHEN n % 2 = 0 THEN '44444444-0000-4000-8000-000000000001'::uuid
            ELSE '44444444-0000-4000-8000-000000000002'::uuid END       AS courier_id,
       date_trunc('hour', now())
         - sum(1 + ('x' || substr(md5('seed-gap-' || n), 1, 4))::bit(16)::int % 5) OVER (ORDER BY n) * interval '1 hour'
         - ((n * 37) % 60) * interval '1 minute'                         AS created_at
FROM generate_series(1, 240) AS n;

INSERT INTO orders (id, customer_id, restaurant_id, restaurant_name, restaurant_address, pickup_lat, pickup_lng,
                    dropoff_address, dropoff_lat, dropoff_lng, comment, courier_id, status,
                    items_total_minor, delivery_fee_minor, total_minor, prep_minutes, created_at, updated_at)
SELECT o.id, o.customer_id, r.id, r.name, r.address, r.lat, r.lng,
       'Demo street ' || (o.n % 90 + 1) || ', Astana',
       51.1450 + ((o.n * 7) % 40 - 20) / 1000.0,
       71.4300 + ((o.n * 11) % 50 - 25) / 1000.0,
       NULL,
       CASE WHEN o.status = 'DELIVERED' THEN o.courier_id END,
       o.status,
       0, 50000, 0, 15, o.created_at, o.created_at + interval '45 minutes'
FROM seed_order o JOIN seed_restaurant r ON r.idx = o.r_idx
ON CONFLICT (id) DO NOTHING;

-- Phase 4 checkout details for the seed orders (only those still without them, so a rerun
-- changes nothing): a structured address, the customer's phone, every 3rd order paid by card (demo).
UPDATE orders o
SET address_street    = (ARRAY['Kabanbay Batyr', 'Turan', 'Mangilik El', 'Kunayev', 'Dostyk', 'Syganak'])[1 + so.n % 6],
    address_building  = (so.n % 90 + 1)::text,
    address_apartment = CASE WHEN so.n % 3 <> 2 THEN (so.n * 7 % 120 + 1)::text END,
    address_entrance  = CASE WHEN so.n % 3 <> 2 THEN (1 + so.n % 4)::text END,
    address_floor     = CASE WHEN so.n % 3 <> 2 THEN (1 + so.n % 12)::text END,
    address_intercom  = CASE WHEN so.n % 8 = 1 THEN (so.n * 7 % 120 + 1)::text || 'K' END,
    dropoff_address   = (ARRAY['Kabanbay Batyr', 'Turan', 'Mangilik El', 'Kunayev', 'Dostyk', 'Syganak'])[1 + so.n % 6]
                        || ' ' || (so.n % 90 + 1),
    contact_phone     = CASE WHEN so.n % 40 = 0 THEN '+77010000002'
                             ELSE '+7701' || lpad((1000000 + so.n % 25)::text, 7, '0') END,
    payment_method    = CASE WHEN so.n % 3 = 0 THEN 'CARD' ELSE 'CASH' END
FROM seed_order so
WHERE o.id = so.id AND o.address_street IS NULL;

-- 1 or 2 lines per order.
INSERT INTO order_items (id, order_id, menu_item_id, name, unit_price_minor, quantity)
SELECT md5('seed-item-' || o.n || '-' || line)::uuid, o.id, i.id, i.name, i.price,
       CASE WHEN line = 1 THEN 1 + o.n % 2 ELSE 1 END
FROM seed_order o
CROSS JOIN LATERAL (VALUES (1, o.n % 4), (2, (o.n + 1) % 4)) AS l(line, k)
JOIN seed_item i ON i.r_idx = o.r_idx AND i.k = l.k
WHERE line = 1 OR o.n % 3 = 0
ON CONFLICT (id) DO NOTHING;

-- Totals from the lines (only for seed orders).
UPDATE orders o
SET items_total_minor = t.sum_items,
    total_minor = t.sum_items + o.delivery_fee_minor
FROM (SELECT order_id, sum(unit_price_minor * quantity) AS sum_items FROM order_items GROUP BY order_id) t
WHERE t.order_id = o.id AND o.id IN (SELECT id FROM seed_order) AND o.items_total_minor = 0;

-- Status history: the full path for delivered orders, CREATED -> CANCELLED for cancelled ones.
INSERT INTO order_status_history (id, order_id, from_status, to_status, actor_id, actor_role, reason, forced, changed_at)
SELECT md5('seed-h-' || o.n || '-' || s.step)::uuid, o.id, s.from_status, s.to_status, 'seed', s.role, s.reason, FALSE,
       o.created_at + s.step * interval '8 minutes'
FROM seed_order o
JOIN (VALUES
        (0, NULL,        'CREATED',   'CUSTOMER',         NULL,          FALSE),
        (1, 'CREATED',   'ACCEPTED',  'RESTAURANT_STAFF', NULL,          FALSE),
        (2, 'ACCEPTED',  'PREPARING', 'RESTAURANT_STAFF', NULL,          FALSE),
        (3, 'PREPARING', 'READY',     'RESTAURANT_STAFF', NULL,          FALSE),
        (4, 'READY',     'PICKED_UP', 'COURIER',          NULL,          FALSE),
        (5, 'PICKED_UP', 'DELIVERED', 'SERVICE',          NULL,          FALSE),
        (1, 'CREATED',   'CANCELLED', 'RESTAURANT_STAFF', 'Out of stock', TRUE)
     ) AS s(step, from_status, to_status, role, reason, for_cancelled)
  ON (o.status = 'DELIVERED' AND NOT s.for_cancelled)
  OR (o.status = 'CANCELLED' AND (s.step = 0 OR s.for_cancelled))
ON CONFLICT (id) DO NOTHING;

-- Dish ratings on the seed orders: 6 of 7 delivered orders rated, stars mostly 4-5 (from md5,
-- so deterministic). restaurant-service's seed holds the same totals per dish (its rating_count
-- and rating_average); scripts/smoke-test.sh checks that a new rating adds exactly 1 to them.
-- The rest stay unrated, so the demo customer may be asked "How was the food?".
INSERT INTO dish_ratings (order_id, menu_item_id, customer_id, restaurant_id, stars, created_at)
SELECT DISTINCT ON (o.id, i.menu_item_id)
       o.id, i.menu_item_id, o.customer_id, o.restaurant_id,
       CASE WHEN g.v = 0 THEN 2 WHEN g.v <= 2 THEN 3 WHEN g.v <= 7 THEN 4 ELSE 5 END,
       h.changed_at + interval '2 hours'
FROM generate_series(1, 240) AS n
JOIN orders o ON o.id = md5('seed-order-' || n)::uuid
JOIN order_items i ON i.order_id = o.id
JOIN order_status_history h ON h.order_id = o.id AND h.to_status = 'DELIVERED'
CROSS JOIN LATERAL (SELECT ('x' || substr(md5('seed-rating-' || n || '-' || i.menu_item_id), 1, 2))::bit(8)::int % 16 AS v) g
WHERE n % 7 <> 0   -- not n % 5: that is also how the seed picks the restaurant
ON CONFLICT (order_id, menu_item_id) DO NOTHING;

-- Phase 7: a few "add your restaurant" requests, so the admin inbox is not empty.
-- Made-up people and numbers; no ip_hash (they did not come through the form).
INSERT INTO partner_requests (id, name, restaurant_name, contact, message, status, note, handled_by,
                              created_at, updated_at) VALUES
 ('77777777-0000-4000-8000-000000000001', 'Aigerim', 'Baursak House', '+7 701 555 0101',
  'Family bakery near Khan Shatyr, baursaks and samsa. We deliver 40-60 orders a day ourselves.',
  'NEW', NULL, NULL, now() - interval '3 hours', now() - interval '3 hours'),
 ('77777777-0000-4000-8000-000000000002', 'Daniyar', 'Steppe Grill', 'grill@example.kz',
  'Shashlik and kebabs on the left bank. Interested in delivery, what are the fees?',
  'CONTACTED', 'Called, sending the contract on Monday.', '55555555-0000-4000-8000-000000000001',
  now() - interval '2 days', now() - interval '1 day'),
 ('77777777-0000-4000-8000-000000000003', 'Test', 'asdf', 'test@example.com', NULL,
  'REJECTED', 'Not a real restaurant.', '55555555-0000-4000-8000-000000000001',
  now() - interval '5 days', now() - interval '5 days')
ON CONFLICT (id) DO NOTHING;

-- Phase 8: one support chat waiting for an operator (customer2), so the admin's Support page has
-- something to answer. customer@damdi.kz starts with an empty chat.
INSERT INTO support_conversations (id, customer_id, status, last_author, last_message_at, created_at) VALUES
 ('88888888-0000-4000-8000-000000000001', '55555555-0000-4000-8000-000000000008', 'NEEDS_HUMAN', 'BOT',
  now() - interval '10 minutes', now() - interval '12 minutes')
ON CONFLICT (id) DO NOTHING;
INSERT INTO support_messages (id, conversation_id, author, admin_id, text, created_at) VALUES
 ('88888888-0000-4000-8000-000000000011', '88888888-0000-4000-8000-000000000001', 'CUSTOMER', NULL,
  'Hi! My plov arrived cold yesterday. Can I get a refund?', now() - interval '11 minutes'),
 ('88888888-0000-4000-8000-000000000012', '88888888-0000-4000-8000-000000000001', 'BOT', NULL,
  'I''m sorry about that. Refunds are handled by our operators, so I''m passing you to one. They will reply here soon.',
  now() - interval '10 minutes')
ON CONFLICT (id) DO NOTHING;

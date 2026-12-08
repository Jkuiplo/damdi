-- Demo couriers for the dev profile. user_id values match the courier logins in
-- order-service's seed (courier@damdi.kz, courier2@damdi.kz). Idempotent.
INSERT INTO couriers (id, user_id, name, phone, vehicle, active, available) VALUES
 ('44444444-0000-4000-8000-000000000001', '55555555-0000-4000-8000-000000000005', 'Timur Courier', '+77010000005', 'BICYCLE', TRUE, TRUE),
 ('44444444-0000-4000-8000-000000000002', '55555555-0000-4000-8000-000000000006', 'Asel Courier',  '+77010000006', 'CAR',     TRUE, FALSE)
ON CONFLICT (id) DO NOTHING;

-- Starting positions near the city centre, so the map has something to show.
INSERT INTO courier_locations (courier_id, lat, lng, heading, updated_at) VALUES
 ('44444444-0000-4000-8000-000000000001', 51.1500, 71.4250, 0, now()),
 ('44444444-0000-4000-8000-000000000002', 51.1300, 71.4200, 0, now())
ON CONFLICT (courier_id) DO NOTHING;

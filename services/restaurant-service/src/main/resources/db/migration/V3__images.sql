-- Phase 3: pictures in the private object-storage bucket. Additions only.
-- image_key = the object's key in the bucket (e.g. images/<restaurant>/<uuid>.jpg). When set,
-- the API returns a short-lived presigned link as imageUrl; image_url (an external link from
-- before) is only used while there is no key.
ALTER TABLE restaurants ADD COLUMN image_key VARCHAR(300);
ALTER TABLE menu_items  ADD COLUMN image_key VARCHAR(300);

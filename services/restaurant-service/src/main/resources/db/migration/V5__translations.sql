ALTER TABLE restaurants ADD source_language varchar(12) NOT NULL DEFAULT '${sourceLanguage}';
ALTER TABLE menu_categories ADD source_language varchar(12) NOT NULL DEFAULT '${sourceLanguage}';
ALTER TABLE menu_items ADD source_language varchar(12) NOT NULL DEFAULT '${sourceLanguage}';

-- Only these fields may leave the service. Keep empty descriptions editable.
CREATE VIEW translation_sources AS
SELECT restaurant_id, entity_type, entity_id, source_language, field, source_text,
       encode(sha256(convert_to(source_text,'UTF8')), 'hex') AS hash
FROM (
    SELECT id restaurant_id, 'RESTAURANT' entity_type, id entity_id, source_language,
           name, description FROM restaurants
    UNION ALL SELECT restaurant_id, 'MENU_ITEM', id, source_language, name, description FROM menu_items
    UNION ALL SELECT restaurant_id, 'CATEGORY', id, source_language, name, null FROM menu_categories
) entities CROSS JOIN LATERAL (VALUES ('name',name), ('description',coalesce(description,''))) f(field,source_text)
WHERE entity_type <> 'CATEGORY' OR field = 'name';

CREATE TABLE content_translations (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    restaurant_id uuid NOT NULL REFERENCES restaurants ON DELETE CASCADE,
    entity_type text NOT NULL, entity_id uuid NOT NULL, field text NOT NULL, lang varchar(12) NOT NULL,
    value varchar(2000), origin text NOT NULL DEFAULT 'AUTO' CHECK(origin IN ('AUTO','MANUAL')),
    source_hash text NOT NULL, status text NOT NULL DEFAULT 'PENDING' CHECK(status IN ('OK','PENDING','FAILED')),
    attempts int NOT NULL DEFAULT 0, last_error_kind text, due timestamptz DEFAULT now(),
    lease uuid, updated_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE(entity_type,entity_id,field,lang)
);
CREATE INDEX translation_queue ON content_translations(due,id) WHERE due IS NOT NULL;
CREATE INDEX translation_menu ON content_translations(restaurant_id);
CREATE TABLE translation_quota (
    restaurant_id uuid PRIMARY KEY REFERENCES restaurants ON DELETE CASCADE,
    minute timestamptz NOT NULL, used int NOT NULL
);

-- Invalidate immediately, even when no worker is running. Manual rows retain the
-- original hash for the review flag. Missing rows are filled by the worker.
CREATE FUNCTION invalidate_translation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    IF TG_OP = 'DELETE' THEN
        DELETE FROM content_translations WHERE entity_type=TG_ARGV[0] AND entity_id=OLD.id;
    ELSE
        UPDATE content_translations t SET source_hash=s.hash, status='PENDING', value=null,
            attempts=0, due=now(), lease=null, last_error_kind=null, updated_at=now()
        FROM translation_sources s
        WHERE s.entity_type=TG_ARGV[0] AND s.entity_id=NEW.id AND t.entity_type=s.entity_type
          AND t.entity_id=s.entity_id AND t.field=s.field AND t.origin='AUTO' AND t.source_hash<>s.hash;
    END IF;
    RETURN NULL;
END $$;
CREATE TRIGGER restaurant_text AFTER UPDATE OF name,description OR DELETE ON restaurants
    FOR EACH ROW EXECUTE FUNCTION invalidate_translation('RESTAURANT');
CREATE TRIGGER category_text AFTER UPDATE OF name OR DELETE ON menu_categories
    FOR EACH ROW EXECUTE FUNCTION invalidate_translation('CATEGORY');
CREATE TRIGGER item_text AFTER UPDATE OF name,description OR DELETE ON menu_items
    FOR EACH ROW EXECUTE FUNCTION invalidate_translation('MENU_ITEM');

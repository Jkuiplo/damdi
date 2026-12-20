-- Flyway re-applies this when the environment changes. Existing rows keep their language.
ALTER TABLE restaurants ALTER COLUMN source_language SET DEFAULT '${sourceLanguage}';
ALTER TABLE menu_categories ALTER COLUMN source_language SET DEFAULT '${sourceLanguage}';
ALTER TABLE menu_items ALTER COLUMN source_language SET DEFAULT '${sourceLanguage}';

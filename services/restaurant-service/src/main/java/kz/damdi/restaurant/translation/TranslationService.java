package kz.damdi.restaurant.translation;

import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import kz.damdi.restaurant.api.ApiException;
import kz.damdi.restaurant.audit.AuditAction;
import kz.damdi.restaurant.audit.AuditService;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.service.RestaurantAccess;
import kz.damdi.restaurant.translation.TranslationDto.Edit;
import kz.damdi.restaurant.translation.TranslationDto.Editor;
import kz.damdi.restaurant.translation.TranslationDto.Field;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.stereotype.Service;

@Service
public class TranslationService {
    private final JdbcClient db;
    private final Languages languages;
    private final TranslationProvider provider;
    private final AuditService audit;

    TranslationService(JdbcClient db, Languages languages, TranslationProvider provider, AuditService audit) {
        this.db = db;
        this.languages = languages;
        this.provider = provider;
        this.audit = audit;
    }

    private void check(UUID rid, CurrentUser actor) {
        if (!RestaurantAccess.canManage(actor, rid)) throw ApiException.forbidden("Cannot manage this restaurant");
    }

    public Editor read(UUID rid, CurrentUser actor) {
        check(rid, actor);
        var fields = db.sql("""
            SELECT entity_type,entity_id,field,source_language,source_text,t.lang,t.value,t.origin,t.status,
              coalesce(t.origin='MANUAL' AND t.source_hash<>s.hash,false) review
            FROM translation_sources s LEFT JOIN content_translations t USING(restaurant_id,entity_type,entity_id,field)
            WHERE restaurant_id=?
            """).param(rid).query(Field.class).list();
        if (fields.isEmpty()) throw ApiException.notFound("Restaurant");
        return new Editor(provider != TranslationProvider.NONE, fields);
    }

    @Transactional
    public void edit(UUID rid, Edit edit, CurrentUser actor) {
        check(rid, actor);
        if (!languages.supported().contains(edit.lang()) || !Set.of("name", "description").contains(edit.field()))
            throw ApiException.badRequest("Invalid language or field");
        if (edit.automatic()) {
            if (provider == TranslationProvider.NONE) throw ApiException.badRequest("Automatic translation disabled");
        } else if (edit.value() == null || edit.value().isBlank() || edit.value().indexOf(0) >= 0) {
            throw ApiException.badRequest("Invalid translation");
        }
        // Only allowlisted SQL identifiers are used. Serialize manual edits with source updates.
        String table = switch (edit.entityType()) {
            case "RESTAURANT" -> "restaurants";
            case "CATEGORY" -> "menu_categories";
            case "MENU_ITEM" -> "menu_items";
            default -> throw ApiException.badRequest("Invalid entity");
        };
        String owner = table.equals("restaurants") ? "id" : "restaurant_id";
        String source = db.sql("SELECT source_language FROM " + table + " WHERE id=? AND " + owner + "=? FOR UPDATE")
            .params(edit.entityId(), rid).query(String.class).optional().orElseThrow(() -> ApiException.notFound("Entity"));
        if (source.equals(edit.lang())) throw ApiException.badRequest("Use the source editor");
        if (table.equals("menu_categories") && !edit.field().equals("name")) {
            throw ApiException.badRequest("Invalid category field");
        }
        int changed = db.sql("""
            INSERT INTO content_translations(restaurant_id,entity_type,entity_id,field,lang,value,origin,source_hash,status,due)
            SELECT restaurant_id,entity_type,entity_id,field,?,?,?,hash,?,CASE WHEN ? THEN now() END
            FROM translation_sources
            WHERE restaurant_id=? AND entity_type=? AND entity_id=? AND field=? AND (NOT ? OR trim(source_text)<>'')
            ON CONFLICT(entity_type,entity_id,field,lang) DO UPDATE SET
              value=excluded.value,origin=excluded.origin,source_hash=excluded.source_hash,status=excluded.status,
              due=excluded.due,attempts=0,lease=null,last_error_kind=null,updated_at=now()
            WHERE excluded.origin='MANUAL' OR content_translations.origin='MANUAL' OR content_translations.status='FAILED'
            """)
            .params(edit.lang(), edit.automatic() ? null : edit.value().trim(), edit.automatic() ? "AUTO" : "MANUAL",
                edit.automatic() ? "PENDING" : "OK", edit.automatic(),
                rid, edit.entityType(), edit.entityId(), edit.field(), edit.automatic()).update();
        if (changed == 0 && edit.automatic() && db.sql("""
            SELECT trim(source_text)='' FROM translation_sources
              WHERE restaurant_id=? AND entity_type=? AND entity_id=? AND field=?
            """).params(rid, edit.entityType(), edit.entityId(), edit.field()).query(Boolean.class).single()) {
            throw ApiException.badRequest("Source field is empty");
        }
        if (changed > 0) audit.record(actor, AuditAction.TRANSLATION_UPDATED, edit.entityType(), edit.entityId(), rid,
            Map.of("fields", List.of(edit.field()), "language", edit.lang()));
    }
}

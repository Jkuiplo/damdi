package kz.damdi.restaurant.translation;

import java.util.*;
import kz.damdi.restaurant.api.RestaurantController;
import org.springframework.core.MethodParameter;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageConverter;
import org.springframework.http.server.*;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.servlet.mvc.method.annotation.ResponseBodyAdvice;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.node.ObjectNode;
import tools.jackson.databind.json.JsonMapper;

/** Decorate only public catalogue GETs. Internal lookup and editor writes always use source DTOs. */
@RestControllerAdvice(assignableTypes = RestaurantController.class)
public class CatalogueLanguage implements ResponseBodyAdvice<Object> {
    private final JdbcClient db;
    private final Languages languages;
    CatalogueLanguage(JdbcClient db, Languages languages) {
        this.db = db;
        this.languages = languages;
    }

    public boolean supports(MethodParameter method, Class<? extends HttpMessageConverter<?>> converter) {
        return method.hasMethodAnnotation(GetMapping.class);
    }

    record Text(UUID entityId, String entityType, String field, String sourceLanguage, String lang, String value) {}

    public Object beforeBodyWrite(Object body, MethodParameter method, MediaType type,
            Class<? extends HttpMessageConverter<?>> converter, ServerHttpRequest request, ServerHttpResponse response) {
        var servlet = ((ServletServerHttpRequest) request).getServletRequest();
        String lang = languages.pick(servlet.getParameter("lang"), servlet.getHeader("Accept-Language"));
        response.getHeaders().add("Vary", "Accept-Language");
        if (lang == null || body == null) return body;
        JsonNode root = JsonMapper.shared().valueToTree(body);
        Map<String, ObjectNode> objects = new HashMap<>();
        collect(root, objects);
        if (objects.isEmpty()) return body;
        var ids = objects.values().stream().map(o -> UUID.fromString(o.path("id").asString())).toList();
        var texts = db.sql("""
            SELECT DISTINCT ON(s.entity_id,s.entity_type,s.field) s.entity_id,s.entity_type,s.field,source_language,lang,value
            FROM translation_sources s LEFT JOIN content_translations t
              ON t.restaurant_id=s.restaurant_id AND t.entity_id=s.entity_id AND t.entity_type=s.entity_type
                AND t.field=s.field AND t.status='OK' AND trim(t.value)<>''
                AND (t.origin='MANUAL' OR t.source_hash=s.hash)
            WHERE s.entity_id IN (:ids)
            ORDER BY s.entity_id,s.entity_type,s.field,(lang=:lang) DESC,lang
            """).param("ids",ids).param("lang",lang).query(Text.class).list();
        for (Text text : texts) {
            var object = objects.get(text.entityType()+text.entityId());
            if (object != null) apply(object,text,lang);
        }
        return root;
    }

    static void apply(ObjectNode object, Text text, String requested) {
        boolean translated = text.value() != null && !text.value().isBlank()
            && (requested.equals(text.lang()) || object.path(text.field()).asString("").isBlank());
        if (translated) object.put(text.field(),text.value());
        String served = translated ? text.lang() : text.sourceLanguage();
        if ("name".equals(text.field())) object.put("language",served);
        object.put(text.field()+"Language",served);
    }

    private static void collect(JsonNode node, Map<String, ObjectNode> objects) {
        if (node.isArray()) node.forEach(n -> collect(n,objects));
        else if (node.has("restaurant")) {
            collect(node.path("restaurant"),objects);
            collect(node.path("categories"),objects);
        } else if (node instanceof ObjectNode object && node.has("id")) {
            String key = node.has("items") ? "CATEGORY" : node.has("categoryId") ? "MENU_ITEM" : "RESTAURANT";
            objects.put(key+node.path("id").asString(),object);
            if (node.has("items")) collect(node.path("items"),objects);
        }
    }
}

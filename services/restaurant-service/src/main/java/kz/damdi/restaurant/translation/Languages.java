package kz.damdi.restaurant.translation;

import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

@Component
record Languages(@Value("${SUPPORTED_LANGUAGES:ru,kk,en}") List<String> supported,
                 @Value("${DEFAULT_LANGUAGE:ru}") String primary) {
    Languages {
        if (!supported.contains(primary) || supported.stream().anyMatch(l -> !l.matches("[a-z]{2,3}"))) {
            throw new IllegalArgumentException("Check SUPPORTED_LANGUAGES and DEFAULT_LANGUAGE");
        }
    }

    String pick(String query, String header) {
        if (query != null) return supported.contains(query) ? query : null;
        if (header == null) return null;
        try {
            return Locale.LanguageRange.parse(header).stream().filter(r -> r.getWeight() > 0)
                .map(r -> r.getRange().split("-")[0]).filter(supported::contains).findFirst().orElse(null);
        } catch (IllegalArgumentException ignored) {
            return null;
        }
    }
}

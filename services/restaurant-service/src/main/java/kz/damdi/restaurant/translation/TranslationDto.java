package kz.damdi.restaurant.translation;

import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;
import java.util.UUID;

final class TranslationDto {
    private TranslationDto() {}

    record Field(String entityType, UUID entityId, String field, String sourceLanguage, String sourceText,
                 String lang, String value, String origin, String status, boolean review) {}
    record Editor(boolean automatic, List<Field> fields) {}
    record Edit(@NotNull String entityType, @NotNull UUID entityId, @NotNull String field,
                @NotNull String lang, @Size(max = 2000) String value, Boolean reset) {
        boolean automatic() { return Boolean.TRUE.equals(reset); }
    }
}

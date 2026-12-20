package kz.damdi.restaurant.translation;

import org.slf4j.LoggerFactory;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.scheduling.annotation.EnableScheduling;

interface TranslationProvider {
    record Result(String text, String error, boolean retryable) {
        static Result ok(String text) { return new Result(text, null, false); }
        static Result failed(String kind, boolean retry) { return new Result(null, kind, retry); }
    }

    TranslationProvider NONE = (text, from, to) -> Result.failed("DISABLED", false);
    Result translate(String text, String from, String to);
}

@Configuration
@EnableScheduling
class TranslationConfig {
    @Bean
    TranslationProvider provider(Environment env) {
        return switch (env.getProperty("TRANSLATION_PROVIDER", "none")) {
            case "none" -> TranslationProvider.NONE;
            case "demo" -> (text, from, to) -> env.getProperty("TRANSLATION_DEMO_FAIL", Boolean.class, false)
                ? TranslationProvider.Result.failed("HTTP_503", true)
                : TranslationProvider.Result.ok(text + " [" + to + "]");
            case "yandex" -> {
                String key = env.getProperty("YANDEX_TRANSLATE_API_KEY", "");
                String folder = env.getProperty("YANDEX_FOLDER_ID", "");
                if (key.isBlank() || folder.isBlank()) {
                    LoggerFactory.getLogger(getClass()).warn("Yandex key or folder missing. Automatic translation disabled.");
                    yield TranslationProvider.NONE;
                }
                yield new YandexProvider(key, folder);
            }
            default -> throw new IllegalArgumentException("Unsupported TRANSLATION_PROVIDER");
        };
    }
}

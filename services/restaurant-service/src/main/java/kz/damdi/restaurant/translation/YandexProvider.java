package kz.damdi.restaurant.translation;

import java.net.URI;
import java.net.http.*;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import tools.jackson.databind.json.JsonMapper;

final class YandexProvider implements TranslationProvider {
    private final HttpClient client = HttpClient.newHttpClient();
    private final String key, folder;
    private final URI uri;
    private final long timeout, budget;

    YandexProvider(String key, String folder) {
        this(key, folder, URI.create("https://translate.api.cloud.yandex.net/translate/v2/translate"), 5000, 12000);
    }

    YandexProvider(String key, String folder, URI uri, long timeout, long budget) {
        this.key = key;
        this.folder = folder;
        this.uri = uri;
        this.timeout = timeout;
        this.budget = budget;
    }

    public Result translate(String text, String from, String to) {
        var json = JsonMapper.shared();
        String body = json.writeValueAsString(Map.of("texts", List.of(text), "folderId", folder,
            "sourceLanguageCode", from, "targetLanguageCode", to, "format", "PLAIN_TEXT"));
        long end = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(budget);
        Result result = Result.failed("TIMEOUT_OR_NETWORK", true);
        for (int i = 0; i < 3; i++) {
            try {
                long delay = 150L * i;
                if (TimeUnit.NANOSECONDS.toMillis(end - System.nanoTime()) <= delay) break;
                if (delay > 0) Thread.sleep(delay);
                long left = TimeUnit.NANOSECONDS.toMillis(end - System.nanoTime());
                if (left <= 0) break;
                var req = HttpRequest.newBuilder(uri).timeout(Duration.ofMillis(Math.min(left, timeout)))
                    .header("Authorization", "Api-Key " + key).header("Content-Type", "application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(body)).build();
                var res = client.sendAsync(req, HttpResponse.BodyHandlers.ofString());
                HttpResponse<String> response;
                try {
                    response = res.get(Math.min(timeout, left), TimeUnit.MILLISECONDS);
                } finally {
                    res.cancel(true);
                }
                int code = response.statusCode();
                if (code == 200) {
                    var field = json.readTree(response.body()).path("translations").path(0).path("text");
                    String value = field.isString() ? field.stringValue() : null;
                    return value == null || value.isBlank() || value.length() > 2000 || value.indexOf(0) >= 0
                        ? Result.failed("MALFORMED_ANSWER", false) : Result.ok(value);
                }
                if (code == 401 || code == 403) return Result.failed("AUTH", false);
                result = Result.failed("HTTP_" + code, code == 429 || code >= 500);
                if (!result.retryable()) return result;
            } catch (InterruptedException ex) {
                Thread.currentThread().interrupt();
                break;
            } catch (java.util.concurrent.TimeoutException | java.util.concurrent.ExecutionException ex) {
                result = Result.failed("TIMEOUT_OR_NETWORK", true);
            } catch (RuntimeException ex) {
                return Result.failed("MALFORMED_ANSWER", false);
            }
        }
        return result;
    }
}

package kz.damdi.order.support;

import java.net.http.HttpClient;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/**
 * Google Gemini through its REST API ({@code models/{model}:generateContent}, key in the
 * {@code x-goog-api-key} header). The answer is requested as JSON {reply, needsHuman}.
 *
 * Resilience: a read timeout per try, at most 1 + {@code maxRetries} tries within a total
 * budget, with backoff, and only for errors that can pass (timeouts, 429, 5xx). Anything
 * unusable (blocked, empty, not the JSON we asked for) is a failure too: the caller then shows
 * the fixed "an operator will reply" text. Provider responses are never logged (they may repeat
 * what the customer wrote), only the kind of failure.
 */
@Component
@ConditionalOnProperty(name = "damdi.support.assistant", havingValue = "gemini")
public class GeminiAssistant implements SupportAssistant {

    private static final Logger log = LoggerFactory.getLogger(GeminiAssistant.class);
    private static final Set<Integer> RETRY = Set.of(429, 500, 502, 503, 504);
    static final int MAX_REPLY_CHARS = 1000;

    /** Waits between retries; replaced in tests so they do not sleep. */
    interface Sleeper {
        void sleep(Duration d) throws InterruptedException;
    }

    private final RestClient http;
    private final String model;
    private final int maxRetries;
    private final Duration budget;
    private final ZoneId zone;
    private final Clock clock;
    private final Sleeper sleeper;

    @Autowired   // two constructors: this one is for Spring, the other for tests
    public GeminiAssistant(RestClient.Builder builder,
                           @Value("${damdi.support.gemini.base-url}") String baseUrl,
                           @Value("${damdi.support.gemini.model}") String model,
                           @Value("${damdi.support.gemini.api-key}") String apiKey,
                           @Value("${damdi.support.gemini.timeout:8s}") Duration timeout,
                           @Value("${damdi.support.gemini.max-retries:2}") int maxRetries,
                           @Value("${damdi.support.gemini.budget:20s}") Duration budget,
                           @Value("${damdi.analytics.timezone}") String timezone, Clock clock) {
        this(builder, baseUrl, model, apiKey, timeout, maxRetries, budget, ZoneId.of(timezone), clock,
            d -> Thread.sleep(d));
    }

    GeminiAssistant(RestClient.Builder builder, String baseUrl, String model, String apiKey, Duration timeout,
                    int maxRetries, Duration budget, ZoneId zone, Clock clock, Sleeper sleeper) {
        if (apiKey == null || apiKey.isBlank()) {
            throw new IllegalStateException("SUPPORT_ASSISTANT=gemini needs GEMINI_API_KEY");
        }
        HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(client);
        factory.setReadTimeout(timeout);
        this.http = builder.clone()
            .baseUrl(baseUrl)
            .requestFactory(factory)
            .defaultHeader("x-goog-api-key", apiKey)
            .build();
        this.model = model;
        this.maxRetries = maxRetries;
        this.budget = budget;
        this.zone = zone;
        this.clock = clock;
        this.sleeper = sleeper;
    }

    @Override
    public Reply answer(Request request) {
        Map<String, Object> body = body(request);
        Instant deadline = clock.instant().plus(budget);
        AssistantException last = null;
        for (int attempt = 0; attempt <= maxRetries; attempt++) {
            if (attempt > 0) {
                Duration backoff = Duration.ofSeconds(1L << (attempt - 1));   // 1 s, 2 s
                if (clock.instant().plus(backoff).isAfter(deadline)) {
                    break;                                                    // no time left for another try
                }
                pause(backoff);
            }
            try {
                String raw = http.post()
                    .uri("/v1beta/models/{model}:generateContent", model)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(body)
                    .retrieve()
                    .body(String.class);
                return parse(raw);
            } catch (RestClientResponseException e) {
                int status = e.getStatusCode().value();
                last = new AssistantException("HTTP_" + status, null);   // the body is not kept on purpose
                if (!RETRY.contains(status)) {
                    break;                                                // 400/401/403/404: retrying won't help
                }
            } catch (ResourceAccessException e) {
                last = new AssistantException("TIMEOUT_OR_NETWORK", null);
            }
            log.warn("Gemini call failed kind={} attempt={}", last.kind(), attempt + 1);
        }
        throw last != null ? last : new AssistantException("NO_ATTEMPT", null);
    }

    /** The request: system rules + order facts, the conversation, and the JSON shape we want back. */
    Map<String, Object> body(Request request) {
        Map<String, Object> body = new LinkedHashMap<>();
        body.put("systemInstruction", Map.of("parts", List.of(Map.of("text",
            SupportPrompt.SYSTEM + "\n" + SupportPrompt.orders(request.orders(), zone)))));
        body.put("contents", contents(request.history()));
        body.put("generationConfig", Map.of(
            "temperature", 0.3,
            "maxOutputTokens", 512,
            "responseMimeType", "application/json",
            "responseJsonSchema", Map.of(
                "type", "object",
                "properties", Map.of(
                    "reply", Map.of("type", "string"),
                    "needsHuman", Map.of("type", "boolean")),
                "required", List.of("reply", "needsHuman"))));
        return body;
    }

    /**
     * Gemini wants turns of "user" and "model", starting with the user. Customer → user; bot and
     * operator → model (operator text marked as such). Consecutive turns of one side are joined.
     */
    static List<Map<String, Object>> contents(List<Turn> history) {
        List<Map<String, Object>> contents = new ArrayList<>();
        String role = null;
        StringBuilder text = new StringBuilder();
        for (Turn t : history) {
            String r = t.author() == Author.CUSTOMER ? "user" : "model";
            if (role == null && !r.equals("user")) {
                continue;                                   // must start with the customer
            }
            String line = t.author() == Author.ADMIN ? "(human operator) " + t.text() : t.text();
            if (r.equals(role)) {
                text.append('\n').append(line);
            } else {
                if (role != null) {
                    contents.add(Map.of("role", role, "parts", List.of(Map.of("text", text.toString()))));
                }
                role = r;
                text = new StringBuilder(line);
            }
        }
        if (role != null) {
            contents.add(Map.of("role", role, "parts", List.of(Map.of("text", text.toString()))));
        }
        return contents;
    }

    static Reply parse(String raw) {
        JsonNode root;
        try {
            root = JsonMapper.shared().readTree(raw == null ? "" : raw);
        } catch (RuntimeException e) {
            throw new AssistantException("MALFORMED_RESPONSE", null);
        }
        if (root == null || root.isMissingNode() || root.isNull()) {
            throw new AssistantException("EMPTY_RESPONSE", null);
        }
        if (root.path("promptFeedback").hasNonNull("blockReason")) {
            throw new AssistantException("BLOCKED", null);
        }
        JsonNode candidate = root.path("candidates").path(0);
        if (candidate.isMissingNode()) {
            throw new AssistantException("NO_CANDIDATE", null);
        }
        String finish = candidate.path("finishReason").asString("");
        if (!finish.isEmpty() && !finish.equals("STOP")) {
            throw new AssistantException("FINISH_" + finish, null);   // SAFETY, MAX_TOKENS, ...
        }
        StringBuilder text = new StringBuilder();
        for (JsonNode part : candidate.path("content").path("parts")) {
            text.append(part.path("text").asString(""));
        }
        JsonNode answer;
        try {
            answer = JsonMapper.shared().readTree(text.toString());
        } catch (RuntimeException e) {
            throw new AssistantException("MALFORMED_ANSWER", null);
        }
        if (answer == null || !answer.isObject() || !answer.path("reply").isString()
            || answer.path("reply").asString().isBlank() || !answer.path("needsHuman").isBoolean()) {
            throw new AssistantException("MALFORMED_ANSWER", null);
        }
        String reply = answer.path("reply").asString().strip();
        if (reply.length() > MAX_REPLY_CHARS) {
            reply = reply.substring(0, MAX_REPLY_CHARS);
        }
        return new Reply(reply, answer.path("needsHuman").asBoolean());
    }

    private void pause(Duration d) {
        try {
            sleeper.sleep(d);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            throw new AssistantException("INTERRUPTED", e);
        }
    }
}

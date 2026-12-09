package kz.damdi.order.support;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.Executors;
import kz.damdi.order.support.SupportAssistant.AssistantException;
import kz.damdi.order.support.SupportAssistant.OrderSummary;
import kz.damdi.order.support.SupportAssistant.Reply;
import kz.damdi.order.support.SupportAssistant.Request;
import kz.damdi.order.support.SupportAssistant.Turn;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.web.client.RestClient;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;

/** The Gemini client against a local fake server: success, retries, no retries, timeouts, bad answers. */
class GeminiAssistantTest {

    /** One scripted answer of the fake server: status, body, and how long to wait first. */
    record Scripted(int status, String body, long delayMs) {
    }

    static final ZoneId ZONE = ZoneId.of("Asia/Almaty");
    static final Request REQUEST = new Request(
        List.of(new Turn(Author.CUSTOMER, "Where is my order?")),
        List.of(new OrderSummary("AB12CD34", "Plov Republic", "PREPARING",
            Instant.parse("2026-12-09T08:00:00Z"), "cash, pay on delivery", false)));

    HttpServer server;
    Deque<Scripted> script = new ConcurrentLinkedDeque<>();
    List<String> bodies = new ArrayList<>();
    List<String> keys = new ArrayList<>();
    List<String> paths = new ArrayList<>();
    List<Duration> sleeps = new ArrayList<>();

    @BeforeEach
    void start() throws IOException {
        server = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.createContext("/", exchange -> {
            synchronized (bodies) {
                bodies.add(new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8));
                keys.add(exchange.getRequestHeaders().getFirst("x-goog-api-key"));
                paths.add(exchange.getRequestURI().getPath());
            }
            Scripted s = script.poll();
            if (s == null) {
                s = new Scripted(500, "{}", 0);
            }
            try {
                Thread.sleep(s.delayMs());
            } catch (InterruptedException e) {
                Thread.currentThread().interrupt();
            }
            byte[] out = s.body().getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "application/json");
            try {
                exchange.sendResponseHeaders(s.status(), out.length);
                exchange.getResponseBody().write(out);
            } catch (IOException ignored) {
                // the client gave up (timeout test)
            }
            exchange.close();
        });
        server.setExecutor(Executors.newCachedThreadPool());
        server.start();
    }

    @AfterEach
    void stop() {
        server.stop(0);
    }

    GeminiAssistant assistant(int maxRetries, Duration timeout) {
        return new GeminiAssistant(RestClient.builder(), "http://127.0.0.1:" + server.getAddress().getPort(),
            "gemini-test", "test-key", timeout, maxRetries, Duration.ofSeconds(20), ZONE, Clock.systemUTC(),
            sleeps::add);
    }

    static String ok(String reply, boolean needsHuman) {
        String answer = JsonMapper.shared().writeValueAsString(Map.of("reply", reply, "needsHuman", needsHuman));
        return JsonMapper.shared().writeValueAsString(Map.of("candidates", List.of(Map.of(
            "finishReason", "STOP",
            "content", Map.of("role", "model", "parts", List.of(Map.of("text", answer)))))));
    }

    @Test
    void answersAndSendsWhatWeExpect() {
        script.add(new Scripted(200, ok("Your order is cooking.", false), 0));

        Reply reply = assistant(2, Duration.ofSeconds(2)).answer(REQUEST);

        assertThat(reply).isEqualTo(new Reply("Your order is cooking.", false));
        assertThat(paths).containsExactly("/v1beta/models/gemini-test:generateContent");
        assertThat(keys).containsExactly("test-key");          // key in the header, never in the URL
        JsonNode sent = JsonMapper.shared().readTree(bodies.getFirst());
        assertThat(sent.path("generationConfig").path("responseMimeType").asString()).isEqualTo("application/json");
        assertThat(sent.path("generationConfig").path("responseJsonSchema").path("required").toString())
            .contains("reply", "needsHuman");
        String system = sent.path("systemInstruction").path("parts").path(0).path("text").asString();
        assertThat(system).contains("#AB12CD34 from Plov Republic", "cooking", "Never invent");
        assertThat(sent.path("contents").path(0).path("role").asString()).isEqualTo("user");
    }

    @Test
    void retriesRateLimitAndServerErrorsWithBackoff() {
        script.add(new Scripted(429, "{\"error\":{\"message\":\"slow down\"}}", 0));
        script.add(new Scripted(503, "{}", 0));
        script.add(new Scripted(200, ok("Hello", false), 0));

        assertThat(assistant(2, Duration.ofSeconds(2)).answer(REQUEST).text()).isEqualTo("Hello");
        assertThat(bodies).hasSize(3);
        assertThat(sleeps).containsExactly(Duration.ofSeconds(1), Duration.ofSeconds(2));
    }

    @Test
    void givesUpAfterTheLastRetry() {
        for (int i = 0; i < 5; i++) {
            script.add(new Scripted(503, "{}", 0));
        }
        assertThatThrownBy(() -> assistant(2, Duration.ofSeconds(2)).answer(REQUEST))
            .isInstanceOf(AssistantException.class).hasMessage("HTTP_503");
        assertThat(bodies).hasSize(3);
    }

    @Test
    void doesNotRetryClientErrors() {
        script.add(new Scripted(400, "{\"error\":{\"message\":\"API key not valid\"}}", 0));

        assertThatThrownBy(() -> assistant(2, Duration.ofSeconds(2)).answer(REQUEST))
            .isInstanceOf(AssistantException.class).hasMessage("HTTP_400")
            .hasNoCause();                                      // the provider's text is not carried along
        assertThat(bodies).hasSize(1);
    }

    @Test
    void timesOutAndRetries() {
        script.add(new Scripted(200, ok("late", false), 1500));
        script.add(new Scripted(200, ok("in time", false), 0));

        assertThat(assistant(1, Duration.ofMillis(300)).answer(REQUEST).text()).isEqualTo("in time");
        assertThat(bodies).hasSize(2);
    }

    @Test
    void stopsWhenTheTotalBudgetIsUsedUp() {
        script.add(new Scripted(503, "{}", 0));
        GeminiAssistant tight = new GeminiAssistant(RestClient.builder(),
            "http://127.0.0.1:" + server.getAddress().getPort(), "gemini-test", "test-key", Duration.ofSeconds(2),
            2, Duration.ofMillis(500), ZONE, Clock.systemUTC(), sleeps::add);

        assertThatThrownBy(() -> tight.answer(REQUEST)).isInstanceOf(AssistantException.class);
        assertThat(bodies).hasSize(1);                          // a 1 s backoff does not fit in 0.5 s
    }

    @Test
    void unusableAnswersAreFailures() {
        assertThatThrownBy(() -> GeminiAssistant.parse("")).hasMessage("EMPTY_RESPONSE");
        assertThatThrownBy(() -> GeminiAssistant.parse("not json")).hasMessage("MALFORMED_RESPONSE");
        assertThatThrownBy(() -> GeminiAssistant.parse("{\"candidates\":[]}")).hasMessage("NO_CANDIDATE");
        assertThatThrownBy(() -> GeminiAssistant.parse("{\"promptFeedback\":{\"blockReason\":\"SAFETY\"}}"))
            .hasMessage("BLOCKED");
        assertThatThrownBy(() -> GeminiAssistant.parse(
            "{\"candidates\":[{\"finishReason\":\"SAFETY\",\"content\":{\"parts\":[]}}]}")).hasMessage("FINISH_SAFETY");
        assertThatThrownBy(() -> GeminiAssistant.parse(
            "{\"candidates\":[{\"finishReason\":\"STOP\",\"content\":{\"parts\":[{\"text\":\"Sure! Your order...\"}]}}]}"))
            .hasMessage("MALFORMED_ANSWER");                     // plain text instead of the JSON we asked for
        assertThatThrownBy(() -> GeminiAssistant.parse(ok(" ", false))).hasMessage("MALFORMED_ANSWER");
        assertThatThrownBy(() -> GeminiAssistant.parse(
            "{\"candidates\":[{\"content\":{\"parts\":[{\"text\":\"{\\\"reply\\\":\\\"hi\\\"}\"}]}}]}"))
            .hasMessage("MALFORMED_ANSWER");                     // needsHuman missing
    }

    @Test
    void longRepliesAreCut() {
        assertThat(GeminiAssistant.parse(ok("x".repeat(5000), true)).text()).hasSize(GeminiAssistant.MAX_REPLY_CHARS);
    }

    @Test
    void conversationBecomesUserAndModelTurns() {
        var contents = GeminiAssistant.contents(List.of(
            new Turn(Author.BOT, "Hello!"),                    // dropped: must start with the user
            new Turn(Author.CUSTOMER, "hi"),
            new Turn(Author.CUSTOMER, "where is my order"),
            new Turn(Author.BOT, "cooking"),
            new Turn(Author.ADMIN, "I checked, 10 minutes"),
            new Turn(Author.CUSTOMER, "thanks")));

        assertThat(contents).extracting(c -> c.get("role")).containsExactly("user", "model", "user");
        assertThat(contents.get(0).toString()).contains("hi\nwhere is my order");
        assertThat(contents.get(1).toString()).contains("cooking\n(human operator) I checked, 10 minutes");
    }

    @Test
    void springKnowsWhichConstructorToUse() {
        // two constructors (Spring's and the tests'): without @Autowired the app does not start with gemini
        assertThat(Arrays.stream(GeminiAssistant.class.getConstructors())
            .filter(c -> c.isAnnotationPresent(Autowired.class))).hasSize(1);
    }

    @Test
    void refusesToStartWithoutAKey() {
        assertThatThrownBy(() -> new GeminiAssistant(RestClient.builder(), "http://x", "m", " ",
            Duration.ofSeconds(1), 0, Duration.ofSeconds(1), ZONE, Clock.systemUTC(), d -> { }))
            .hasMessageContaining("GEMINI_API_KEY");
    }
}

package kz.damdi.restaurant.translation;

import static org.assertj.core.api.Assertions.assertThat;
import com.sun.net.httpserver.HttpServer;
import java.net.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;
import org.springframework.mock.env.MockEnvironment;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import tools.jackson.databind.json.JsonMapper;

class TranslationTest {
    @Test void disabledAndMissingCredentialsNeverCallTheNetwork() {
        var config = new TranslationConfig();
        var env = new MockEnvironment();
        assertThat(config.provider(env)).isSameAs(TranslationProvider.NONE);
        env.setProperty("TRANSLATION_PROVIDER", "demo");
        assertThat(config.provider(env).translate("Soup", "ru", "kk").text()).isEqualTo("Soup [kk]");
        env.setProperty("TRANSLATION_PROVIDER", "none");
        assertThat(config.provider(env)).isSameAs(TranslationProvider.NONE);
        env.setProperty("TRANSLATION_PROVIDER", "yandex");
        assertThat(config.provider(env)).isSameAs(TranslationProvider.NONE);
        env.setProperty("YANDEX_FOLDER_ID", "folder");
        assertThat(config.provider(env)).isSameAs(TranslationProvider.NONE);
    }

    @Test void fallback() {
        var langs = new Languages(List.of("ru","kk","en"),"ru");
        assertThat(langs.pick("kk","en")).isEqualTo("kk");
        assertThat(langs.pick(null,"fr, en-US;q=0.8")).isEqualTo("en");
        var node = JsonMapper.shared().createObjectNode().put("name","A");
        var row = new CatalogueLanguage.Text(null,"CATEGORY","name","ru","kk","B");
        CatalogueLanguage.apply(node,row,"en");
        assertThat(node.path("name").asString()).isEqualTo("A");
        node.put("name","");
        CatalogueLanguage.apply(node,row,"en");
        assertThat(node.path("name").asString()).isEqualTo("B");
        CatalogueLanguage.apply(node,row,"kk");
        assertThat(node.path("language").asString()).isEqualTo("kk");
    }

    @ParameterizedTest @ValueSource(ints={429,503,400,401,403,200,201,408})
    void retries(int code) throws Exception {
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        var calls = new AtomicInteger();
        server.createContext("/", exchange -> {
            try (exchange) {
                int count = calls.incrementAndGet();
                if (code==408) try { Thread.sleep(1000); } catch (InterruptedException ignored) {}
                byte[] body = (count>1 ? "{\"translations\":[{\"text\":\"OK\"}]}" :
                    code==201 ? "{\"translations\":[{\"text\":\"\"}]}" : "bad").getBytes();
                exchange.sendResponseHeaders(count>1 || code==201 ? 200 : code,body.length);
                exchange.getResponseBody().write(body);
            }
        });
        server.start();
        try {
            var provider = new YandexProvider("test","folder",URI.create("http://127.0.0.1:"+server.getAddress().getPort()),
                code==408 ? 100 : 1500, code==408 ? 400 : 4000);
            long start = System.nanoTime();
            var result = provider.translate("X","ru","kk");
            if (code==408) {
                assertThat(result.error()).isEqualTo("TIMEOUT_OR_NETWORK");
                assertThat(System.nanoTime()-start).isLessThan(950_000_000L);
            } else if (code==429 || code==503) {
                assertThat(result.text()).isEqualTo("OK");
                assertThat(calls.get()).isEqualTo(2);
            } else {
                assertThat(calls.get()).isOne();
                assertThat(result.error()).isEqualTo(code<300 ? "MALFORMED_ANSWER" : code==400 ? "HTTP_400" : "AUTH");
            }
        } finally { server.stop(0); }
    }
}

package kz.damdi.courier.routing;

import java.net.http.HttpClient;
import kz.damdi.courier.config.DamdiProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/** Picks the routing provider from ROUTING_PROVIDER (osrm | 2gis). */
@Configuration
public class RoutingConfig {

    @Bean
    RoutingService routingService(RestClient.Builder builder, DamdiProperties props) {
        DamdiProperties.Routing cfg = props.routing();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
            HttpClient.newBuilder().connectTimeout(cfg.timeout()).build());
        factory.setReadTimeout(cfg.timeout());

        // Ask for gzip only: some servers answer "deflate" with raw deflate data that the
        // JDK client cannot decode ("incorrect header check"); gzip is unambiguous.
        RestClient.Builder base = builder.clone()
            .requestFactory(factory)
            .defaultHeader(HttpHeaders.ACCEPT_ENCODING, "gzip");

        RoutingProvider provider = switch (cfg.provider()) {
            case "osrm" -> new OsrmRoutingProvider(base.clone().baseUrl(cfg.osrmUrl()).build());
            case "2gis" -> new TwoGisRoutingProvider(base.clone().baseUrl(cfg.twogisUrl()).build(), cfg.twogisKey());
            default -> throw new IllegalStateException("Unknown ROUTING_PROVIDER: " + cfg.provider());
        };
        return new RoutingService(provider);
    }
}

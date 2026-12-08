package kz.damdi.courier.geocoding;

import java.net.http.HttpClient;
import kz.damdi.courier.config.DamdiProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/** Picks the geocoding provider from GEOCODING_PROVIDER (nominatim | 2gis). */
@Configuration
public class GeocodingConfig {

    @Bean
    GeocodingService geocodingService(RestClient.Builder builder, DamdiProperties props) {
        DamdiProperties.Geocoding cfg = props.geocoding();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(
            HttpClient.newBuilder().connectTimeout(cfg.timeout()).build());
        factory.setReadTimeout(cfg.timeout());
        RestClient.Builder base = builder.clone()
            .requestFactory(factory)
            .defaultHeader(HttpHeaders.ACCEPT_ENCODING, "gzip")   // see RoutingConfig
            .defaultHeader(HttpHeaders.USER_AGENT, cfg.userAgent()); // required by Nominatim's usage policy

        GeocodingProvider provider = switch (cfg.provider()) {
            case "nominatim" -> new NominatimGeocodingProvider(base.clone().baseUrl(cfg.nominatimUrl()).build(),
                cfg.language());
            case "2gis" -> new TwoGisGeocodingProvider(base.clone().baseUrl(cfg.twogisUrl()).build(), cfg.twogisKey());
            default -> throw new IllegalStateException("Unknown GEOCODING_PROVIDER: " + cfg.provider());
        };
        return new GeocodingService(provider);
    }
}

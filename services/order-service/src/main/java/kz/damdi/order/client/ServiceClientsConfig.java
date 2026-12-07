package kz.damdi.order.client;

import java.net.http.HttpClient;
import kz.damdi.order.config.CorrelationIdFilter;
import kz.damdi.order.config.DamdiProperties;
import kz.damdi.order.config.TokenService;
import org.slf4j.MDC;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpHeaders;
import org.springframework.http.client.ClientHttpRequestInterceptor;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.web.client.RestClient;

/**
 * HTTP clients for the other services. Every outgoing call carries:
 *  - a short-lived SERVICE token (the /internal endpoints require it)
 *  - the current X-Request-Id, so one request can be followed across services in the logs
 * and has timeouts, so a slow dependency cannot hang our threads.
 */
@Configuration
public class ServiceClientsConfig {

    @Bean
    RestClient restaurantRestClient(RestClient.Builder builder, DamdiProperties props, TokenService tokens) {
        return build(builder, props.services().restaurantUrl(), props, tokens);
    }

    @Bean
    RestClient courierRestClient(RestClient.Builder builder, DamdiProperties props, TokenService tokens) {
        return build(builder, props.services().courierUrl(), props, tokens);
    }

    private static RestClient build(RestClient.Builder builder, String baseUrl, DamdiProperties props,
                                    TokenService tokens) {
        HttpClient http = HttpClient.newBuilder().connectTimeout(props.services().connectTimeout()).build();
        JdkClientHttpRequestFactory factory = new JdkClientHttpRequestFactory(http);
        factory.setReadTimeout(props.services().readTimeout());

        ClientHttpRequestInterceptor headers = (request, body, execution) -> {
            request.getHeaders().setBearerAuth(tokens.forService());
            String requestId = MDC.get(CorrelationIdFilter.MDC_KEY);
            if (requestId != null) {
                request.getHeaders().set(CorrelationIdFilter.HEADER, requestId);
            }
            return execution.execute(request, body);
        };
        return builder.clone()
            .baseUrl(baseUrl)
            .requestFactory(factory)
            .defaultHeader(HttpHeaders.ACCEPT, "application/json")
            .requestInterceptor(headers)
            .build();
    }
}

package kz.damdi.courier.photoresults;

import jakarta.validation.Validator;
import kz.damdi.courier.service.DeliveryService;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import software.amazon.awssdk.auth.credentials.DefaultCredentialsProvider;
import software.amazon.awssdk.regions.Region;
import software.amazon.awssdk.services.sqs.SqsClient;
import tools.jackson.databind.json.JsonMapper;

/**
 * Turns the queue reader on only when PHOTO_RESULTS_QUEUE_URL is set (AWS). Credentials: the
 * pod's IAM role (EKS Pod Identity), found by the SDK's default chain, never a stored key.
 */
@Configuration
@ConditionalOnExpression("!'${damdi.photo-results.queue-url:}'.isBlank()")
class PhotoResultsQueueConfig {

    @Bean(destroyMethod = "close")
    @ConditionalOnMissingBean(SqsClient.class) // tests bring a fake one
    SqsClient photoResultsSqsClient(@Value("${damdi.photo-results.region}") String region) {
        return SqsClient.builder()
            .region(Region.of(region))
            .credentialsProvider(DefaultCredentialsProvider.builder().build())
            .build();
    }

    @Bean
    PhotoResultsListener photoResultsListener(SqsClient photoResultsSqsClient,
                                              @Value("${damdi.photo-results.queue-url}") String queueUrl,
                                              DeliveryService deliveryService, JsonMapper json,
                                              Validator validator) {
        return new PhotoResultsListener(photoResultsSqsClient, queueUrl, deliveryService, json, validator);
    }
}

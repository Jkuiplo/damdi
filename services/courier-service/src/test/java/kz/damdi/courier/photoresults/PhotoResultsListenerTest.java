package kz.damdi.courier.photoresults;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import jakarta.validation.Validation;
import java.util.function.Consumer;
import kz.damdi.courier.api.ApiException;
import kz.damdi.courier.api.dto.VerificationResult;
import kz.damdi.courier.service.DeliveryService;
import org.junit.jupiter.api.Test;
import org.springframework.boot.autoconfigure.AutoConfigurations;
import org.springframework.boot.jackson.autoconfigure.JacksonAutoConfiguration;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.boot.validation.autoconfigure.ValidationAutoConfiguration;
import software.amazon.awssdk.services.sqs.SqsClient;
import software.amazon.awssdk.services.sqs.model.DeleteMessageRequest;
import software.amazon.awssdk.services.sqs.model.Message;
import software.amazon.awssdk.services.sqs.model.ReceiveMessageResponse;
import tools.jackson.databind.json.JsonMapper;

class PhotoResultsListenerTest {

    private final SqsClient sqs = mock(SqsClient.class);
    private final DeliveryService deliveries = mock(DeliveryService.class);
    private final PhotoResultsListener listener = new PhotoResultsListener(sqs, "https://sqs/q", deliveries,
        JsonMapper.builder().build(), Validation.buildDefaultValidatorFactory().getValidator());

    private static Message msg(String body) {
        return Message.builder().messageId("m1").receiptHandle("rh-1").body(body).build();
    }

    private static final String VALID = """
        {"objectKey":"deliveries/o/p.jpg","verified":true,"confidence":0.91,
         "reason":"Delivery visible: Box (91%)","resultKey":"verifications/deliveries/o/p.jpg.json"}""";

    @Test
    void appliesTheResultThenDeletesTheMessage() {
        assertThat(listener.handle(msg(VALID))).isTrue();
        verify(deliveries).applyVerification(new VerificationResult("deliveries/o/p.jpg", true, 0.91,
            "Delivery visible: Box (91%)", "verifications/deliveries/o/p.jpg.json"));
        verify(sqs).deleteMessage(any(Consumer.class));
    }

    @Test
    void unknownPhotoIsDroppedNotRetried() {
        when(deliveries.applyVerification(any())).thenThrow(ApiException.notFound("Photo"));
        assertThat(listener.handle(msg(VALID))).isTrue();
        verify(sqs).deleteMessage(any(Consumer.class));
    }

    @Test
    void failureLeavesTheMessageForARetry() {
        when(deliveries.applyVerification(any())).thenThrow(new IllegalStateException("db down"));
        assertThat(listener.handle(msg(VALID))).isFalse();
        verify(sqs, never()).deleteMessage(any(Consumer.class));
        verify(sqs, never()).deleteMessage(any(DeleteMessageRequest.class));
    }

    @Test
    void unreadableOrInvalidMessagesAreNeverApplied() {
        assertThat(listener.handle(msg("not json"))).isFalse();
        assertThat(listener.handle(msg("{\"verified\":true}"))).isFalse();   // objectKey missing
        verify(deliveries, never()).applyVerification(any());
        verify(sqs, never()).deleteMessage(any(Consumer.class));
    }

    @Test
    void queueReaderIsOnlyCreatedWhenAQueueIsConfigured() {
        when(sqs.receiveMessage(any(Consumer.class))).thenReturn(ReceiveMessageResponse.builder().build());
        var runner = new ApplicationContextRunner()
            .withConfiguration(AutoConfigurations.of(JacksonAutoConfiguration.class, ValidationAutoConfiguration.class))
            .withBean(DeliveryService.class, () -> deliveries)
            .withBean(SqsClient.class, () -> sqs)
            .withUserConfiguration(PhotoResultsQueueConfig.class)
            .withPropertyValues("damdi.photo-results.region=ap-southeast-2");
        runner.run(ctx -> assertThat(ctx).doesNotHaveBean(PhotoResultsListener.class));
        runner.withPropertyValues("damdi.photo-results.queue-url=https://sqs.ap-southeast-2.amazonaws.com/1/q")
            .run(ctx -> {
                assertThat(ctx).hasNotFailed().hasSingleBean(PhotoResultsListener.class);
                ctx.getBean(PhotoResultsListener.class).stop(); // don't poll a fake queue
            });
    }
}

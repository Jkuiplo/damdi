package kz.damdi.courier.photoresults;

import jakarta.validation.Validator;
import java.util.concurrent.atomic.AtomicBoolean;
import kz.damdi.courier.api.dto.VerificationResult;
import kz.damdi.courier.service.DeliveryService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.http.HttpStatus;
import org.springframework.web.server.ResponseStatusException;
import software.amazon.awssdk.services.sqs.SqsClient;
import software.amazon.awssdk.services.sqs.model.Message;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.json.JsonMapper;

/**
 * Reads the photo-verifier's results from the queue and applies them exactly like
 * {@code POST /internal/photos/result} does ({@link DeliveryService#applyVerification}).
 *
 * <p>One background thread "long-polls": each request waits up to 20 s for messages, so an
 * idle queue costs ~3 requests a minute and a result arrives within a second. A message is
 * deleted only after it was applied. If applying fails (database restarting...), the message
 * becomes visible again after the queue's visibility timeout and is retried; after 5 failed
 * receives SQS moves it to the dead-letter queue. Retries are safe: a second result for the
 * same photo is ignored. With several replicas each takes different messages.
 */
public class PhotoResultsListener implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(PhotoResultsListener.class);
    private static final int WAIT_SECONDS = 20;

    private final SqsClient sqs;
    private final String queueUrl;
    private final DeliveryService deliveries;
    private final JsonMapper json;
    private final Validator validator;
    private final AtomicBoolean running = new AtomicBoolean();
    private Thread thread;

    PhotoResultsListener(SqsClient sqs, String queueUrl, DeliveryService deliveries, JsonMapper json,
                         Validator validator) {
        this.sqs = sqs;
        this.queueUrl = queueUrl;
        this.deliveries = deliveries;
        this.json = json;
        this.validator = validator;
    }

    @Override
    public void start() {
        running.set(true);
        thread = Thread.ofPlatform().name("photo-results").daemon().start(this::loop);
        log.info("Reading photo verification results from queue {}", queueUrl);
    }

    @Override
    public void stop() {
        running.set(false);
        if (thread != null) {
            thread.interrupt();
        }
    }

    @Override
    public boolean isRunning() {
        return running.get();
    }

    private void loop() {
        while (running.get()) {
            try {
                pollOnce();
            } catch (RuntimeException e) {
                if (!running.get()) {
                    return; // interrupted by stop()
                }
                log.error("Reading the photo results queue failed, retrying in 5 s: {}", e.getMessage());
                sleep(5_000);
            }
        }
    }

    /** One long-poll: receive up to 10 messages and handle each. */
    void pollOnce() {
        var messages = sqs.receiveMessage(r -> r.queueUrl(queueUrl).maxNumberOfMessages(10)
            .waitTimeSeconds(WAIT_SECONDS)).messages();
        messages.forEach(this::handle);
    }

    /** @return whether the message was done with (and deleted). */
    boolean handle(Message message) {
        VerificationResult result;
        try {
            result = json.readValue(message.body(), VerificationResult.class);
        } catch (JacksonException e) {
            log.error("Unreadable photo result left for the dead-letter queue messageId={}", message.messageId());
            return false;
        }
        var violations = validator.validate(result);
        if (!violations.isEmpty()) {
            log.error("Invalid photo result left for the dead-letter queue messageId={} problems={}",
                message.messageId(), violations.size());
            return false;
        }
        try {
            deliveries.applyVerification(result);
        } catch (ResponseStatusException e) {
            if (e.getStatusCode() != HttpStatus.NOT_FOUND) {
                log.error("Applying photo result failed, the queue will retry objectKey={}: {}",
                    result.objectKey(), e.getMessage());
                return false;
            }
            // A photo courier-service never asked for (uploaded by hand): nothing to retry.
            log.warn("Photo unknown, result dropped objectKey={}", result.objectKey());
        } catch (RuntimeException e) {
            log.error("Applying photo result failed, the queue will retry objectKey={}: {}",
                result.objectKey(), e.getMessage());
            return false;
        }
        sqs.deleteMessage(r -> r.queueUrl(queueUrl).receiptHandle(message.receiptHandle()));
        return true;
    }

    private static void sleep(long millis) {
        try {
            Thread.sleep(millis);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}

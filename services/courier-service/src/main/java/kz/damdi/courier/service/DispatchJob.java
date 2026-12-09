package kz.damdi.courier.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.EnableScheduling;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * Passes run-out offers on, every DISPATCH_TICK, on every replica. No extra library for
 * "run only once in the cluster": the database rows are locked with SKIP LOCKED (see
 * {@link DispatchService#processDue}), so replicas share the work instead of repeating it.
 * Off in tests that drive {@code processDue} themselves (damdi.dispatch.job-enabled=false).
 */
@Component
@EnableScheduling
@ConditionalOnProperty(name = "damdi.dispatch.job-enabled", havingValue = "true", matchIfMissing = true)
public class DispatchJob {

    private static final Logger log = LoggerFactory.getLogger(DispatchJob.class);

    private final DispatchService dispatch;

    public DispatchJob(DispatchService dispatch) {
        this.dispatch = dispatch;
    }

    @Scheduled(fixedDelayString = "${damdi.dispatch.tick:5s}", initialDelayString = "${damdi.dispatch.tick:5s}")
    public void run() {
        try {
            dispatch.processDue();
        } catch (RuntimeException e) {
            // e.g. the database is restarting: log and try again on the next tick
            log.error("Dispatch job run failed: {}", e.getMessage());
        }
    }
}

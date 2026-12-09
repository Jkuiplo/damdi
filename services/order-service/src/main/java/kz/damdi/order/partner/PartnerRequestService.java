package kz.damdi.order.partner;

import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
import kz.damdi.order.api.ApiException;
import kz.damdi.order.api.dto.PageDto;
import kz.damdi.order.audit.AuditAction;
import kz.damdi.order.audit.AuditService;
import kz.damdi.order.config.CurrentUser;
import kz.damdi.order.config.DamdiProperties;
import kz.damdi.order.domain.User;
import kz.damdi.order.repository.UserRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/**
 * Partner requests: stored from the public form, handled by admins. Names, contacts and messages
 * are personal data: they are never logged (ids only) and never written to the audit log.
 */
@Service
public class PartnerRequestService {

    private static final Logger log = LoggerFactory.getLogger(PartnerRequestService.class);

    private static final int MAX_PAGE = 100;

    private final PartnerRequestRepository requests;
    private final UserRepository users;
    private final AuditService audit;
    private final Clock clock;
    private final SecretKeySpec ipKey;
    private final int maxPerHour;

    public PartnerRequestService(PartnerRequestRepository requests, UserRepository users, AuditService audit,
                                 DamdiProperties props, Clock clock,
                                 @Value("${damdi.partner-requests.max-per-hour:5}") int maxPerHour) {
        this.maxPerHour = maxPerHour;
        this.requests = requests;
        this.users = users;
        this.audit = audit;
        this.clock = clock;
        // The JWT secret doubles as the key, so there is no new secret to manage. Keyed, because
        // all IPv4 addresses could simply be tried against a plain hash.
        this.ipKey = new SecretKeySpec(props.jwt().secret().getBytes(StandardCharsets.UTF_8), "HmacSHA256");
    }

    /** Returns quietly in every accepted case, including the honeypot: a bot learns nothing. */
    @Transactional
    public void submit(PartnerRequestForm form, String clientIp) {
        if (form.website() != null && !form.website().isBlank()) {
            log.info("Partner request dropped: honeypot field filled");
            return;
        }
        Instant now = clock.instant();
        String ipHash = hashIp(clientIp);
        if (requests.countByIpHashAndCreatedAtAfter(ipHash, now.minus(Duration.ofHours(1))) >= maxPerHour) {
            throw new ApiException(HttpStatus.TOO_MANY_REQUESTS,
                "Too many requests from your network. Please try again in an hour or call us.");
        }
        PartnerRequest saved = requests.save(new PartnerRequest(form.name().strip(), form.restaurantName().strip(),
            form.contact().strip(), blankToNull(form.message()), ipHash, now));
        log.info("Partner request received id={}", saved.getId());
    }

    @Transactional(readOnly = true)
    public PartnerRequestPage list(PartnerRequestStatus status, int page, int size) {
        var pageable = PageRequest.of(Math.max(0, page), Math.clamp(size, 1, MAX_PAGE));
        var found = status == null
            ? requests.findAllByOrderByCreatedAtDesc(pageable)
            : requests.findByStatusOrderByCreatedAtDesc(status, pageable);
        Map<String, Long> counts = new LinkedHashMap<>();
        for (PartnerRequestStatus s : PartnerRequestStatus.values()) {
            counts.put(s.name(), 0L);
        }
        for (Object[] row : requests.countByStatus()) {
            counts.put(((PartnerRequestStatus) row[0]).name(), (Long) row[1]);
        }
        return new PartnerRequestPage(PageDto.from(found, this::toDto), counts);
    }

    @Transactional(readOnly = true)
    public PartnerRequestDto get(UUID id) {
        return toDto(find(id));
    }

    @Transactional
    public PartnerRequestDto update(UUID id, PartnerRequestUpdate update, CurrentUser admin) {
        PartnerRequest r = find(id);
        Instant now = clock.instant();
        if (update.restaurantId() != null && update.status() == null) {
            throw ApiException.badRequest("restaurantId is only for status CREATED");
        }
        if (update.status() != null && update.status() != r.getStatus()) {
            PartnerRequestStatus from = r.getStatus();
            r.changeStatus(update.status(), update.restaurantId(), admin.userId(), now);
            Map<String, Object> details = new LinkedHashMap<>();
            details.put("from", from.name());
            details.put("to", update.status().name());
            if (update.restaurantId() != null) {
                details.put("restaurantId", update.restaurantId().toString());
            }
            audit.record(admin, AuditAction.PARTNER_REQUEST_STATUS_CHANGED, AuditService.PARTNER_REQUEST, id, details);
            log.info("Partner request status changed id={} from={} to={}", id, from, update.status());
        }
        if (update.note() != null) {
            r.setNote(update.note(), admin.userId(), now);
        }
        return toDto(r);
    }

    private PartnerRequest find(UUID id) {
        return requests.findById(id).orElseThrow(() -> ApiException.notFound("Partner request"));
    }

    private PartnerRequestDto toDto(PartnerRequest r) {
        String handledBy = r.getHandledBy() == null ? null
            : users.findById(r.getHandledBy()).map(User::getFullName).orElse(null);
        return PartnerRequestDto.from(r, handledBy);
    }

    String hashIp(String ip) {
        try {
            Mac mac = Mac.getInstance("HmacSHA256");
            mac.init(ipKey);
            return HexFormat.of().formatHex(mac.doFinal(ip.getBytes(StandardCharsets.UTF_8)));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException("HmacSHA256 not available", e);
        }
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }
}

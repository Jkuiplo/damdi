package kz.damdi.courier.service;

import java.time.Clock;
import java.util.List;
import java.util.UUID;
import kz.damdi.courier.api.ApiException;
import kz.damdi.courier.api.dto.LocationDto;
import kz.damdi.courier.api.dto.PhotoDto;
import kz.damdi.courier.api.dto.TrackingDto;
import kz.damdi.courier.api.dto.UploadUrlResponse;
import kz.damdi.courier.api.dto.VerificationResult;
import kz.damdi.courier.client.OrderClient;
import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.domain.Assignment;
import kz.damdi.courier.domain.Courier;
import kz.damdi.courier.domain.DeliveryPhoto;
import kz.damdi.courier.domain.PhotoStatus;
import kz.damdi.courier.repository.AssignmentRepository;
import kz.damdi.courier.repository.CourierLocationRepository;
import kz.damdi.courier.repository.CourierRepository;
import kz.damdi.courier.repository.DeliveryPhotoRepository;
import kz.damdi.courier.storage.FileStorage;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Live tracking and the delivery-photo flow. (Who delivers an order: {@link DispatchService}.) */
@Service
public class DeliveryService {

    private static final Logger log = LoggerFactory.getLogger(DeliveryService.class);

    private final CourierRepository couriers;
    private final CourierLocationRepository locations;
    private final AssignmentRepository assignments;
    private final DeliveryPhotoRepository photos;
    private final OrderClient orderClient;
    private final FileStorage storage;
    private final Clock clock;

    public DeliveryService(CourierRepository couriers,
                           CourierLocationRepository locations, AssignmentRepository assignments,
                           DeliveryPhotoRepository photos, OrderClient orderClient, FileStorage storage, Clock clock) {
        this.couriers = couriers;
        this.locations = locations;
        this.assignments = assignments;
        this.photos = photos;
        this.orderClient = orderClient;
        this.storage = storage;
        this.clock = clock;
    }

    /** One poll of the live map: courier position plus pickup and drop-off points. */
    @Transactional(readOnly = true)
    public TrackingDto tracking(UUID orderId, CurrentUser user) {
        Assignment a = watchable(orderId, user);
        Courier c = couriers.findById(a.getCourierId()).orElseThrow(() -> ApiException.notFound("Courier"));
        return new TrackingDto(orderId, c.getId(), c.getName(), c.getVehicle(),
            a.getFinishedAt() == null ? locations.findById(c.getId())
                .filter(l -> !l.getUpdatedAt().isBefore(clock.instant().minusSeconds(90)))
                .map(LocationDto::from).orElse(null) : null,
            new TrackingDto.Point(a.getPickupLat(), a.getPickupLng()),
            new TrackingDto.Point(a.getDropoffLat(), a.getDropoffLng()));
    }

    /**
     * Step 1 of the photo flow: a presigned URL the courier app uploads to directly.
     * The upload then triggers the verifier through the storage event, which calls
     * {@link #applyVerification} (see docs/architecture.md, "Delivery photo flow").
     */
    @Transactional
    public UploadUrlResponse requestUploadUrl(UUID orderId, String contentType, CurrentUser user) {
        Assignment a = assignments.lockCurrent(orderId).orElseThrow(() -> ApiException.notFound("Delivery"));
        if (!a.getCourierId().equals(user.courierId())) {
            throw ApiException.forbidden("This order is not assigned to you");
        }
        OrderClient.OrderView order = orderClient.get(orderId);
        if (!"PICKED_UP".equals(order.status())) {
            throw ApiException.conflict("Upload the photo after picking up the order (status is " + order.status() + ")");
        }
        if (!a.getCourierId().equals(order.courierId())) {
            throw ApiException.conflict("Courier assignment changed");
        }
        if (photos.existsByOrderIdAndStatus(orderId, PhotoStatus.PENDING)
            || photos.existsByOrderIdAndStatus(orderId, PhotoStatus.VERIFIED)) {
            throw ApiException.conflict("A delivery photo has already been submitted. Check its status.");
        }
        UUID photoId = UUID.randomUUID();
        String key = "deliveries/" + orderId + "/" + photoId + extensionFor(contentType);
        photos.save(new DeliveryPhoto(photoId, orderId, a.getCourierId(), key, clock.instant()));
        FileStorage.PresignedUpload upload = storage.presignUpload(key, contentType);
        log.info("Photo upload URL issued orderId={} photoId={}", orderId, photoId);
        return new UploadUrlResponse(photoId, upload.method(), upload.url().toString(), upload.headers(),
            upload.expiresAt());
    }

    @org.springframework.scheduling.annotation.Scheduled(fixedDelay = 5000)
    @Transactional
    public void expireUploads() {
        photos.expirePending(clock.instant().minusSeconds(90));
    }

    @Transactional(readOnly = true)
    public List<PhotoDto> photos(UUID orderId, CurrentUser user) {
        watchable(orderId, user);
        return photos.findByOrderIdOrderByCreatedAtDesc(orderId).stream()
            // PENDING photos may not be uploaded yet, so no download link for them
            .map(p -> PhotoDto.from(p, p.getStatus() != PhotoStatus.VERIFIED ? null
                : storage.presignDownload(p.getObjectKey()).toString()))
            .toList();
    }

    /**
     * Step 3 of the photo flow, called by the verifier function. Storage events can
     * be delivered more than once, so a second result for the same photo is ignored.
     */
    @Transactional
    public PhotoDto applyVerification(VerificationResult result) {
        DeliveryPhoto photo = photos.findByObjectKey(result.objectKey())
            .orElseThrow(() -> ApiException.notFound("Photo"));
        if (photo.getStatus() != PhotoStatus.PENDING) {
            return PhotoDto.from(photo, null);
        }
        // Serialize the callback with admin reassignment, including a return to the same courier.
        Assignment current = null;
        if (result.verified()) {
            current = assignments.lockCurrent(photo.getOrderId()).orElse(null);
            if (current == null || !current.getCourierId().equals(photo.getCourierId())
                || current.getAssignedAt().isAfter(photo.getCreatedAt())) {
                photo.recordResult(false, result.confidence(), "Courier assignment changed",
                    result.resultKey(), clock.instant());
                return PhotoDto.from(photo, null);
            }
        }
        photo.recordResult(result.verified(), result.confidence(), result.reason(),
            result.resultKey(), clock.instant());
        log.info("Photo verified photoId={} orderId={} verified={}", photo.getId(), photo.getOrderId(),
            result.verified());
        if (current != null) {
            try {
                orderClient.markDelivered(photo.getOrderId());
                current.finish(clock.instant());   // free again
            } catch (ApiException e) {
                if (e.getStatusCode().value() == HttpStatus.SERVICE_UNAVAILABLE.value()) {
                    // order-service is down: fail the whole call. The transaction rolls back (photo stays
                    // PENDING), the function reports the error, and storage re-sends the event later.
                    throw e;
                }
                // e.g. an admin already forced another status: keep the photo result, report the mismatch
                log.warn("Photo verified but order not marked delivered orderId={}: {}", photo.getOrderId(),
                    e.getReason());
            }
        }
        return PhotoDto.from(photo, null);
    }

    private Assignment watchable(UUID orderId, CurrentUser user) {
        Assignment a = assignments.current(orderId)
            .orElseThrow(() -> ApiException.notFound("Delivery")); // no courier yet
        if (!DeliveryAccess.canWatch(user, a)) {
            throw ApiException.notFound("Delivery");
        }
        return a;
    }

    private static String extensionFor(String contentType) {
        return switch (contentType) {
            case "image/png" -> ".png";
            case "image/webp" -> ".webp";
            default -> ".jpg";
        };
    }
}

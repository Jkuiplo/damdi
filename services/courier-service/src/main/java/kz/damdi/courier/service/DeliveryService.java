package kz.damdi.courier.service;

import java.time.Clock;
import java.util.List;
import java.util.UUID;
import kz.damdi.courier.api.ApiException;
import kz.damdi.courier.api.dto.AssignmentDto;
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

/** Claiming orders, live tracking, and the delivery-photo flow. */
@Service
public class DeliveryService {

    private static final Logger log = LoggerFactory.getLogger(DeliveryService.class);

    private final CourierService courierService;
    private final CourierRepository couriers;
    private final CourierLocationRepository locations;
    private final AssignmentRepository assignments;
    private final DeliveryPhotoRepository photos;
    private final OrderClient orderClient;
    private final FileStorage storage;
    private final Clock clock;

    public DeliveryService(CourierService courierService, CourierRepository couriers,
                           CourierLocationRepository locations, AssignmentRepository assignments,
                           DeliveryPhotoRepository photos, OrderClient orderClient, FileStorage storage, Clock clock) {
        this.courierService = courierService;
        this.couriers = couriers;
        this.locations = locations;
        this.assignments = assignments;
        this.photos = photos;
        this.orderClient = orderClient;
        this.storage = storage;
        this.clock = clock;
    }

    /**
     * A courier takes an order. order-service is the source of truth: it sets the
     * courier only if nobody else has (otherwise 409). Then we keep our own copy
     * for tracking. Retrying is safe: both steps are idempotent for the same courier.
     */
    @Transactional
    public AssignmentDto claim(UUID orderId, CurrentUser user) {
        Courier courier = courierService.ownProfile(user);
        if (!courier.canTakeOrders()) {
            throw ApiException.conflict("Go online (and be active) to take orders");
        }
        var existing = assignments.findByOrderId(orderId);
        if (existing.isPresent()) {
            if (existing.get().getCourierId().equals(courier.getId())) {
                return AssignmentDto.from(existing.get());
            }
            throw ApiException.conflict("Another courier already took this order");
        }
        OrderClient.OrderView order = orderClient.assignCourier(orderId, courier.getId());
        Assignment a = assignments.save(new Assignment(order.id(), courier.getId(), order.customerId(),
            order.restaurantId(), order.pickupLat(), order.pickupLng(), order.dropoffLat(), order.dropoffLng(),
            clock.instant()));
        log.info("Order claimed orderId={} courierId={}", orderId, courier.getId());
        return AssignmentDto.from(a);
    }

    /** One poll of the live map: courier position plus pickup and drop-off points. */
    @Transactional(readOnly = true)
    public TrackingDto tracking(UUID orderId, CurrentUser user) {
        Assignment a = watchable(orderId, user);
        Courier c = couriers.findById(a.getCourierId()).orElseThrow(() -> ApiException.notFound("Courier"));
        return new TrackingDto(orderId, c.getId(), c.getName(), c.getVehicle(),
            LocationDto.from(locations.findById(c.getId()).orElse(null)),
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
        Assignment a = assignments.findByOrderId(orderId).orElseThrow(() -> ApiException.notFound("Delivery"));
        if (!a.getCourierId().equals(user.courierId())) {
            throw ApiException.forbidden("This order is not assigned to you");
        }
        OrderClient.OrderView order = orderClient.get(orderId);
        if (!"PICKED_UP".equals(order.status())) {
            throw ApiException.conflict("Upload the photo after picking up the order (status is " + order.status() + ")");
        }
        UUID photoId = UUID.randomUUID();
        String key = "deliveries/" + orderId + "/" + photoId + extensionFor(contentType);
        photos.save(new DeliveryPhoto(photoId, orderId, a.getCourierId(), key, clock.instant()));
        FileStorage.PresignedUpload upload = storage.presignUpload(key, contentType);
        log.info("Photo upload URL issued orderId={} photoId={}", orderId, photoId);
        return new UploadUrlResponse(photoId, upload.method(), upload.url().toString(), upload.headers(),
            upload.expiresAt());
    }

    @Transactional(readOnly = true)
    public List<PhotoDto> photos(UUID orderId, CurrentUser user) {
        watchable(orderId, user);
        return photos.findByOrderIdOrderByCreatedAtDesc(orderId).stream()
            // PENDING photos may not be uploaded yet, so no download link for them
            .map(p -> PhotoDto.from(p, p.getStatus() == PhotoStatus.PENDING ? null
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
        boolean recorded = photo.recordResult(result.verified(), result.confidence(), result.reason(),
            result.resultKey(), clock.instant());
        if (!recorded) {
            log.info("Duplicate verification result ignored photoId={}", photo.getId());
            return PhotoDto.from(photo, null);
        }
        log.info("Photo verified photoId={} orderId={} verified={}", photo.getId(), photo.getOrderId(),
            result.verified());
        if (result.verified()) {
            try {
                orderClient.markDelivered(photo.getOrderId());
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
        Assignment a = assignments.findByOrderId(orderId)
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

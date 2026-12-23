package kz.damdi.courier.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.net.URI;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.courier.api.ApiException;
import kz.damdi.courier.api.dto.VerificationResult;
import kz.damdi.courier.client.OrderClient;
import kz.damdi.courier.config.CurrentUser;
import kz.damdi.courier.domain.Assignment;
import kz.damdi.courier.domain.Courier;
import kz.damdi.courier.domain.DeliveryPhoto;
import kz.damdi.courier.domain.PhotoStatus;
import kz.damdi.courier.domain.Roles;
import kz.damdi.courier.repository.AssignmentRepository;
import kz.damdi.courier.repository.CourierLocationRepository;
import kz.damdi.courier.repository.CourierRepository;
import kz.damdi.courier.repository.DeliveryPhotoRepository;
import kz.damdi.courier.storage.FileStorage;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

class DeliveryServiceTest {

    static final Instant NOW = Instant.parse("2026-01-01T10:00:00Z");
    static final UUID ORDER = UUID.randomUUID();
    static final UUID CUSTOMER = UUID.randomUUID();

    CourierRepository couriers = mock(CourierRepository.class);
    CourierLocationRepository locations = mock(CourierLocationRepository.class);
    AssignmentRepository assignments = mock(AssignmentRepository.class);
    DeliveryPhotoRepository photos = mock(DeliveryPhotoRepository.class);
    OrderClient orderClient = mock(OrderClient.class);
    FileStorage storage = mock(FileStorage.class);
    DeliveryService service;

    Courier courier;
    CurrentUser courierUser;

    @BeforeEach
    void setUp() {
        Clock clock = Clock.fixed(NOW, ZoneOffset.UTC);
        service = new DeliveryService(couriers, locations,
            assignments, photos, orderClient, storage, clock);
        courier = new Courier(UUID.randomUUID(), "Timur", null, "BICYCLE", NOW);
        courier.setAvailable(true);
        courierUser = new CurrentUser(courier.getUserId().toString(), Roles.COURIER, null, courier.getId());
        when(couriers.findById(courier.getId())).thenReturn(Optional.of(courier));
        when(assignments.lockCurrent(ORDER)).thenReturn(Optional.of(assignment()));
        when(assignments.save(any())).thenAnswer(inv -> inv.getArgument(0));
    }

    private OrderClient.OrderView order(String status, UUID courierId) {
        return new OrderClient.OrderView(ORDER, CUSTOMER, UUID.randomUUID(), courierId, status, 43.25, 76.94, 43.24, 76.93);
    }

    private Assignment assignment() {
        return new Assignment(ORDER, courier.getId(), CUSTOMER, UUID.randomUUID(), 43.25, 76.94, 43.24, 76.93, NOW);
    }

    @Test
    void uploadUrlOnlyAfterPickup() {
        when(assignments.lockCurrent(ORDER)).thenReturn(Optional.of(assignment()));
        when(orderClient.get(ORDER)).thenReturn(order("READY", courier.getId()));
        assertThatThrownBy(() -> service.requestUploadUrl(ORDER, "image/jpeg", courierUser))
            .isInstanceOf(ApiException.class)
            .hasMessageContaining("after picking up");
    }

    @Test
    void uploadUrlIsIssuedWithKeyUnderTheOrder() {
        when(assignments.lockCurrent(ORDER)).thenReturn(Optional.of(assignment()));
        when(orderClient.get(ORDER)).thenReturn(order("PICKED_UP", courier.getId()));
        when(storage.presignUpload(anyString(), anyString())).thenAnswer(inv -> new FileStorage.PresignedUpload(
            URI.create("http://s3/" + inv.getArgument(0)), "PUT", Map.of("Content-Type", "image/png"), NOW));

        var res = service.requestUploadUrl(ORDER, "image/png", courierUser);

        assertThat(res.url()).isEqualTo("http://s3/deliveries/" + ORDER + "/" + res.photoId() + ".png");
        verify(photos).save(any(DeliveryPhoto.class));
    }

    @Test
    void pendingPhotoPreventsDuplicateUpload() {
        when(assignments.lockCurrent(ORDER)).thenReturn(Optional.of(assignment()));
        when(orderClient.get(ORDER)).thenReturn(order("PICKED_UP", courier.getId()));
        when(photos.existsByOrderIdAndStatus(ORDER, PhotoStatus.PENDING)).thenReturn(true);
        assertThatThrownBy(() -> service.requestUploadUrl(ORDER, "image/jpeg", courierUser))
            .hasMessageContaining("already been submitted");
        verify(storage, never()).presignUpload(anyString(), anyString());
    }

    @Test
    void otherCourierCannotUpload() {
        when(assignments.lockCurrent(ORDER)).thenReturn(Optional.of(assignment()));
        CurrentUser other = new CurrentUser(UUID.randomUUID().toString(), Roles.COURIER, null, UUID.randomUUID());
        assertThatThrownBy(() -> service.requestUploadUrl(ORDER, "image/jpeg", other))
            .hasMessageContaining("not assigned to you");
    }

    @Test
    void verifiedPhotoMarksOrderDeliveredExactlyOnce() {
        DeliveryPhoto photo = new DeliveryPhoto(UUID.randomUUID(), ORDER, courier.getId(), "k1", NOW);
        when(photos.findByObjectKey("k1")).thenReturn(Optional.of(photo));
        var result = new VerificationResult("k1", true, 0.93, "Door and package visible", "results/k1.json");

        Assignment current = assignment();
        when(assignments.lockCurrent(ORDER)).thenReturn(Optional.of(current));

        service.applyVerification(result);
        service.applyVerification(result); // storage events may arrive twice

        assertThat(photo.getStatus()).isEqualTo(PhotoStatus.VERIFIED);
        verify(orderClient, times(1)).markDelivered(ORDER);
        assertThat(current.getFinishedAt()).isEqualTo(NOW);   // the courier is free for new offers
    }

    @Test
    void verifiedPhotoFailsWhenOrderServiceIsDownSoTheEventIsRetried() {
        DeliveryPhoto photo = new DeliveryPhoto(UUID.randomUUID(), ORDER, courier.getId(), "k3", NOW);
        when(photos.findByObjectKey("k3")).thenReturn(Optional.of(photo));
        doThrow(new ApiException(HttpStatus.SERVICE_UNAVAILABLE, "down"))
            .when(orderClient).markDelivered(ORDER);

        assertThatThrownBy(() -> service.applyVerification(
            new VerificationResult("k3", true, 0.9, "ok", null))).isInstanceOf(ApiException.class);
    }

    @Test
    void verifiedPhotoIsKeptWhenOrderWasForcedElsewhere() {
        DeliveryPhoto photo = new DeliveryPhoto(UUID.randomUUID(), ORDER, courier.getId(), "k4", NOW);
        when(photos.findByObjectKey("k4")).thenReturn(Optional.of(photo));
        doThrow(ApiException.conflict("Order is CANCELLED")).when(orderClient).markDelivered(ORDER);

        service.applyVerification(new VerificationResult("k4", true, 0.9, "ok", null));

        assertThat(photo.getStatus()).isEqualTo(PhotoStatus.VERIFIED);
    }

    @Test
    void rejectedPhotoDoesNotDeliver() {
        DeliveryPhoto photo = new DeliveryPhoto(UUID.randomUUID(), ORDER, courier.getId(), "k2", NOW);
        when(photos.findByObjectKey("k2")).thenReturn(Optional.of(photo));

        service.applyVerification(new VerificationResult("k2", false, 0.2, "Image too small", null));

        assertThat(photo.getStatus()).isEqualTo(PhotoStatus.REJECTED);
        verify(orderClient, never()).markDelivered(any());
    }

    @Test
    void stalePhotoCannotFinishANewAssignment() {
        DeliveryPhoto photo = new DeliveryPhoto(UUID.randomUUID(), ORDER, UUID.randomUUID(), "old", NOW);
        when(photos.findByObjectKey("old")).thenReturn(Optional.of(photo));
        service.applyVerification(new VerificationResult("old", true, 0.95, "ok", null));
        assertThat(photo.getStatus()).isEqualTo(PhotoStatus.REJECTED);
        verify(orderClient, never()).markDelivered(any());
    }

    @Test
    void staleLocationIsNotShownAsLive() {
        when(assignments.current(ORDER)).thenReturn(Optional.of(assignment()));
        var location = mock(kz.damdi.courier.domain.CourierLocation.class);
        when(locations.findById(courier.getId())).thenReturn(Optional.of(location));
        CurrentUser owner = new CurrentUser(CUSTOMER.toString(), Roles.CUSTOMER, null, null);
        when(location.getUpdatedAt()).thenReturn(NOW.minusSeconds(91));
        assertThat(service.tracking(ORDER, owner).courierLocation()).isNull();
        when(location.getUpdatedAt()).thenReturn(NOW.minusSeconds(5));
        assertThat(service.tracking(ORDER, owner).courierLocation()).isNotNull();
    }

    @Test
    void completedDeliveryDoesNotExposeLiveLocation() {
        Assignment current = assignment();
        current.finish(NOW);
        when(assignments.current(ORDER)).thenReturn(Optional.of(current));
        CurrentUser owner = new CurrentUser(CUSTOMER.toString(), Roles.CUSTOMER, null, null);
        assertThat(service.tracking(ORDER, owner).courierLocation()).isNull();
        verify(locations, never()).findById(any());
    }

    @Test
    void trackingIsHiddenFromOtherCustomers() {
        when(assignments.current(ORDER)).thenReturn(Optional.of(assignment()));
        CurrentUser stranger = new CurrentUser(UUID.randomUUID().toString(), Roles.CUSTOMER, null, null);
        assertThatThrownBy(() -> service.tracking(ORDER, stranger)).hasMessageContaining("not found");

        CurrentUser owner = new CurrentUser(CUSTOMER.toString(), Roles.CUSTOMER, null, null);
        assertThat(service.tracking(ORDER, owner).courierName()).isEqualTo("Timur");
    }
}

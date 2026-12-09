package kz.damdi.restaurant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import kz.damdi.restaurant.api.ApiException;
import kz.damdi.restaurant.api.dto.ImageUploadRequest.Target;
import kz.damdi.restaurant.api.dto.ImageUploadRequest;
import kz.damdi.restaurant.audit.AuditAction;
import kz.damdi.restaurant.audit.AuditService;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.config.Roles;
import kz.damdi.restaurant.domain.MenuItem;
import kz.damdi.restaurant.repository.MenuItemRepository;
import kz.damdi.restaurant.repository.RestaurantRepository;
import kz.damdi.restaurant.storage.ImageStorage.PresignedUpload;
import kz.damdi.restaurant.storage.ImageStorage.StoredObject;
import kz.damdi.restaurant.storage.ImageStorage;
import kz.damdi.restaurant.storage.StorageProperties;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import software.amazon.awssdk.core.exception.SdkClientException;

class ImageServiceTest {

    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 0x10, 'J', 'F', 'I', 'F', 0, 1};

    private final MenuItemRepository items = mock(MenuItemRepository.class);
    private final ImageStorage storage = mock(ImageStorage.class);
    private final AuditService audit = mock(AuditService.class);
    private final StorageProperties props = new StorageProperties("http://minio:9000", "", "us-east-1", "k", "s",
        true, "catalog-images", Duration.ofMinutes(5), Duration.ofHours(1), 5 * 1024 * 1024);
    private final ImageService service =
        new ImageService(mock(RestaurantRepository.class), items, storage, props, audit);

    private final UUID restaurantId = UUID.randomUUID();
    private final CurrentUser owner = new CurrentUser(UUID.randomUUID(), Roles.RESTAURANT_OWNER, restaurantId);
    private MenuItem item;
    private String uploaded;

    @BeforeEach
    void setUp() {
        TransactionSynchronizationManager.initSynchronization();   // as inside @Transactional
        item = new MenuItem(restaurantId, UUID.randomUUID(), "Beef samsa", 90000);
        when(items.findById(item.getId())).thenReturn(Optional.of(item));
        uploaded = ImageService.incomingPrefix(restaurantId, Target.MENU_ITEM, item.getId()) + UUID.randomUUID();
    }

    @AfterEach
    void tearDown() {
        TransactionSynchronizationManager.clearSynchronization();
    }

    private void storedAs(String key, long size, byte[] start) {
        when(storage.find(key)).thenReturn(Optional.of(new StoredObject(size, "image/jpeg")));
        when(storage.readStart(key, ImageFormat.HEADER_BYTES)).thenReturn(start);
    }

    private static void commit() {
        TransactionSynchronizationManager.getSynchronizations().forEach(TransactionSynchronization::afterCommit);
    }

    private static void assertStatus(Runnable call, HttpStatus status) {
        assertThatThrownBy(call::run).isInstanceOfSatisfying(ApiException.class,
            e -> assertThat(e.getStatusCode()).isEqualTo(status));
    }

    @Test
    void uploadLinkIsForAKeyTheServerChoosesUnderThisDish() {
        when(storage.presignUpload(anyString(), eq("image/png"), eq(1000L))).thenAnswer(inv -> new PresignedUpload(
            URI.create("/catalog-images/" + inv.getArgument(0)), "PUT", Map.of(), Instant.now()));
        var res = service.uploadUrl(restaurantId,
            new ImageUploadRequest(Target.MENU_ITEM, item.getId(), "image/png", 1000), owner);
        assertThat(res.key()).startsWith("incoming/" + restaurantId + "/menu_item/" + item.getId() + "/");
        assertThat(res.maxBytes()).isEqualTo(5 * 1024 * 1024);
    }

    @Test
    void uploadLinkRefusesOtherTypesTooLargeFilesAndOtherRestaurantsDishes() {
        assertStatus(() -> service.uploadUrl(restaurantId,
            new ImageUploadRequest(Target.MENU_ITEM, item.getId(), "image/svg+xml", 1000), owner), HttpStatus.BAD_REQUEST);
        assertStatus(() -> service.uploadUrl(restaurantId,
            new ImageUploadRequest(Target.MENU_ITEM, item.getId(), "image/jpeg", 6 * 1024 * 1024), owner),
            HttpStatus.BAD_REQUEST);
        UUID otherRestaurant = UUID.randomUUID();
        CurrentUser otherOwner = new CurrentUser(UUID.randomUUID(), Roles.RESTAURANT_OWNER, otherRestaurant);
        assertStatus(() -> service.uploadUrl(otherRestaurant,   // their own restaurant id, but our dish
            new ImageUploadRequest(Target.MENU_ITEM, item.getId(), "image/jpeg", 1000), otherOwner), HttpStatus.NOT_FOUND);
        CurrentUser staff = new CurrentUser(UUID.randomUUID(), Roles.RESTAURANT_STAFF, restaurantId);
        assertStatus(() -> service.uploadUrl(restaurantId,
            new ImageUploadRequest(Target.MENU_ITEM, item.getId(), "image/jpeg", 1000), staff), HttpStatus.FORBIDDEN);
        verifyNoInteractions(storage);
    }

    @Test
    void aConfirmedPictureIsCheckedCopiedUnderItsDetectedTypeAndAudited() {
        storedAs(uploaded, 200_000, JPEG);
        service.setItemImage(restaurantId, item.getId(), uploaded, owner);

        assertThat(item.getImageKey()).matches("images/" + restaurantId + "/[0-9a-f-]{36}\\.jpg");
        verify(storage).copy(uploaded, item.getImageKey(), "image/jpeg");
        verify(storage).delete(uploaded);
        verify(audit).record(owner, AuditAction.IMAGE_CHANGED, AuditService.MENU_ITEM, item.getId(), restaurantId,
            Map.of("name", "Beef samsa"));
    }

    @Test
    void keysThatWereNotIssuedForThisDishAreRefusedWithoutTouchingStorage() {
        String prefix = ImageService.incomingPrefix(restaurantId, Target.MENU_ITEM, item.getId());
        for (String key : new String[] {
            ImageService.incomingPrefix(UUID.randomUUID(), Target.MENU_ITEM, item.getId()) + UUID.randomUUID(),
            ImageService.incomingPrefix(restaurantId, Target.MENU_ITEM, UUID.randomUUID()) + UUID.randomUUID(),
            ImageService.incomingPrefix(restaurantId, Target.RESTAURANT, restaurantId) + UUID.randomUUID(),
            prefix + "../../" + UUID.randomUUID(),
            prefix + UUID.randomUUID() + "/x",
            "images/" + restaurantId + "/someone-elses.jpg"}) {
            assertStatus(() -> service.setItemImage(restaurantId, item.getId(), key, owner), HttpStatus.BAD_REQUEST);
        }
        verifyNoInteractions(storage);
        assertThat(item.getImageKey()).isNull();
    }

    @Test
    void aTextFileNamedLikeAPictureOrAnOversizedUploadIsRefused() {
        storedAs(uploaded, 500, "<html><script>".getBytes(StandardCharsets.US_ASCII));
        assertStatus(() -> service.setItemImage(restaurantId, item.getId(), uploaded, owner), HttpStatus.BAD_REQUEST);

        storedAs(uploaded, 6 * 1024 * 1024, JPEG);   // the browser ignored the signed size
        assertStatus(() -> service.setItemImage(restaurantId, item.getId(), uploaded, owner), HttpStatus.BAD_REQUEST);

        verify(storage, never()).copy(any(), any(), any());
        assertThat(item.getImageKey()).isNull();
    }

    @Test
    void theReplacedPictureIsDeletedOnlyAfterCommitAndSeedPicturesNever() {
        item.setImageKey("images/" + restaurantId + "/old.jpg");
        storedAs(uploaded, 200_000, JPEG);
        service.setItemImage(restaurantId, item.getId(), uploaded, owner);
        verify(storage, never()).delete("images/" + restaurantId + "/old.jpg");
        commit();
        verify(storage).delete("images/" + restaurantId + "/old.jpg");

        TransactionSynchronizationManager.clearSynchronization();
        TransactionSynchronizationManager.initSynchronization();
        item.setImageKey("seed/beef-samsa.jpg");                 // shared demo picture
        service.removeItemImage(restaurantId, item.getId(), owner);
        commit();
        verify(storage, never()).delete("seed/beef-samsa.jpg");
        assertThat(item.getImageKey()).isNull();
        verify(audit).record(owner, AuditAction.IMAGE_REMOVED, AuditService.MENU_ITEM, item.getId(), restaurantId,
            Map.of("name", "Beef samsa"));
    }

    @Test
    void storageDownMeans503() {
        when(storage.find(uploaded)).thenThrow(SdkClientException.create("connection refused"));
        assertStatus(() -> service.setItemImage(restaurantId, item.getId(), uploaded, owner),
            HttpStatus.SERVICE_UNAVAILABLE);
    }
}

package kz.damdi.restaurant.service;

import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import kz.damdi.restaurant.api.ApiException;
import kz.damdi.restaurant.api.dto.ImageUploadRequest.Target;
import kz.damdi.restaurant.api.dto.ImageUploadRequest;
import kz.damdi.restaurant.api.dto.ImageUploadResponse;
import kz.damdi.restaurant.audit.AuditAction;
import kz.damdi.restaurant.audit.AuditService;
import kz.damdi.restaurant.config.CurrentUser;
import kz.damdi.restaurant.domain.MenuItem;
import kz.damdi.restaurant.domain.Restaurant;
import kz.damdi.restaurant.repository.MenuItemRepository;
import kz.damdi.restaurant.repository.RestaurantRepository;
import kz.damdi.restaurant.storage.ImageStorage;
import kz.damdi.restaurant.storage.StorageProperties;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import software.amazon.awssdk.core.exception.SdkException;

/**
 * Pictures of restaurants and dishes, in three steps:
 * <ol>
 *   <li>{@link #uploadUrl}: checks who asks, the declared type and size, and hands out a 5-minute
 *       upload link for a key the server chooses: {@code incoming/<restaurant>/<target>/<id>/<uuid>}.</li>
 *   <li>The browser uploads the file straight to storage.</li>
 *   <li>{@code set...Image}: trusts nothing the client said. The key must be one we could have
 *       issued for exactly this restaurant and target; the stored file must exist, be within the
 *       size limit and really be JPEG/PNG/WebP (first bytes). Only then is it copied to
 *       {@code images/<restaurant>/<uuid>.<ext>} and saved on the row.</li>
 * </ol>
 * Uploads that are never confirmed stay under incoming/, which a bucket lifecycle rule empties
 * after a day (minio-init.sh). Pictures are restaurant data, not personal data: no faces needed.
 */
@Service
public class ImageService {

    private static final Logger log = LoggerFactory.getLogger(ImageService.class);
    private static final Pattern UUID_PATTERN =
        Pattern.compile("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
    /** Only pictures under this prefix are ever deleted (the seed's shared pictures live under seed/). */
    private static final String FINAL_PREFIX = "images/";

    private final RestaurantRepository restaurants;
    private final MenuItemRepository items;
    private final ImageStorage storage;
    private final StorageProperties props;
    private final AuditService audit;

    public ImageService(RestaurantRepository restaurants, MenuItemRepository items, ImageStorage storage,
                        StorageProperties props, AuditService audit) {
        this.restaurants = restaurants;
        this.items = items;
        this.storage = storage;
        this.props = props;
        this.audit = audit;
    }

    @Transactional(readOnly = true)
    public ImageUploadResponse uploadUrl(UUID restaurantId, ImageUploadRequest req, CurrentUser user) {
        requireManage(user, restaurantId);
        if (!ImageFormat.CONTENT_TYPES.contains(req.contentType())) {
            throw ApiException.badRequest("Please choose a JPEG, PNG or WebP picture.");
        }
        requireSize(req.sizeBytes());
        if (req.target() == Target.RESTAURANT) {
            if (!req.targetId().equals(restaurantId)) {
                throw ApiException.badRequest("targetId must be the restaurant's id");
            }
            restaurant(restaurantId);
        } else {
            item(restaurantId, req.targetId());
        }
        String key = incomingPrefix(restaurantId, req.target(), req.targetId()) + UUID.randomUUID();
        var upload = call(() -> storage.presignUpload(key, req.contentType(), req.sizeBytes()));
        return new ImageUploadResponse(upload.url().toString(), upload.method(), upload.headers(), key,
            upload.expiresAt(), props.maxImageBytes());
    }

    @Transactional
    public Restaurant setRestaurantImage(UUID restaurantId, String key, CurrentUser user) {
        requireManage(user, restaurantId);
        Restaurant r = restaurant(restaurantId);
        String finalKey = store(restaurantId, Target.RESTAURANT, restaurantId, key);
        deleteAfterCommit(r.getImageKey());
        r.setImageKey(finalKey);
        audit.record(user, AuditAction.IMAGE_CHANGED, AuditService.RESTAURANT, restaurantId, restaurantId,
            Map.of("name", r.getName()));
        return r;
    }

    @Transactional
    public Restaurant removeRestaurantImage(UUID restaurantId, CurrentUser user) {
        requireManage(user, restaurantId);
        Restaurant r = restaurant(restaurantId);
        if (r.getImageKey() != null || r.getImageUrl() != null) {
            deleteAfterCommit(r.getImageKey());
            r.setImageKey(null);
            r.setImageUrl(null);
            audit.record(user, AuditAction.IMAGE_REMOVED, AuditService.RESTAURANT, restaurantId, restaurantId,
                Map.of("name", r.getName()));
        }
        return r;
    }

    @Transactional
    public MenuItem setItemImage(UUID restaurantId, UUID itemId, String key, CurrentUser user) {
        requireManage(user, restaurantId);
        MenuItem item = item(restaurantId, itemId);
        String finalKey = store(restaurantId, Target.MENU_ITEM, itemId, key);
        deleteAfterCommit(item.getImageKey());
        item.setImageKey(finalKey);
        audit.record(user, AuditAction.IMAGE_CHANGED, AuditService.MENU_ITEM, itemId, restaurantId,
            Map.of("name", item.getName()));
        return item;
    }

    @Transactional
    public MenuItem removeItemImage(UUID restaurantId, UUID itemId, CurrentUser user) {
        requireManage(user, restaurantId);
        MenuItem item = item(restaurantId, itemId);
        if (item.getImageKey() != null || item.getImageUrl() != null) {
            deleteAfterCommit(item.getImageKey());
            item.setImageKey(null);
            item.setImageUrl(null);
            audit.record(user, AuditAction.IMAGE_REMOVED, AuditService.MENU_ITEM, itemId, restaurantId,
                Map.of("name", item.getName()));
        }
        return item;
    }

    // ---- helpers ----

    static String incomingPrefix(UUID restaurantId, Target target, UUID targetId) {
        return "incoming/" + restaurantId + "/" + target.name().toLowerCase() + "/" + targetId + "/";
    }

    /** Checks an uploaded file and copies it to its final key, which it returns. */
    private String store(UUID restaurantId, Target target, UUID targetId, String key) {
        String prefix = incomingPrefix(restaurantId, target, targetId);
        // exactly "<prefix><uuid>": no other restaurant's or dish's upload, no "../", no made-up key
        if (!key.startsWith(prefix) || !UUID_PATTERN.matcher(key.substring(prefix.length())).matches()) {
            throw ApiException.badRequest("This upload does not belong here. Please upload the picture again.");
        }
        var stored = call(() -> storage.find(key))
            .orElseThrow(() -> ApiException.badRequest("The upload was not found. Please upload the picture again."));
        requireSize(stored.sizeBytes());
        ImageFormat format = ImageFormat.detect(call(() -> storage.readStart(key, ImageFormat.HEADER_BYTES)))
            .orElseThrow(() -> ApiException.badRequest("This file is not a JPEG, PNG or WebP picture."));
        String finalKey = FINAL_PREFIX + restaurantId + "/" + UUID.randomUUID() + "." + format.extension();
        call(() -> {
            storage.copy(key, finalKey, format.contentType());   // the type we detected, not the declared one
            storage.delete(key);
            return null;
        });
        // If the transaction fails after this, the copy stays unused: harmless, and rare.
        return finalKey;
    }

    private void requireSize(long sizeBytes) {
        if (sizeBytes > props.maxImageBytes()) {
            throw ApiException.badRequest("The picture is too large: at most "
                + props.maxImageBytes() / (1024 * 1024) + " MB.");
        }
    }

    /** The old picture is deleted only once the new one is saved: a rollback keeps it in use. */
    private void deleteAfterCommit(String oldKey) {
        if (oldKey == null || !oldKey.startsWith(FINAL_PREFIX)) {
            return;
        }
        TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
            @Override
            public void afterCommit() {
                try {
                    storage.delete(oldKey);
                } catch (SdkException e) {   // only an unused file is left behind
                    log.warn("Could not delete replaced picture {}: {}", oldKey, e.getMessage());
                }
            }
        });
    }

    private interface StorageCall<T> {
        T run();
    }

    private static <T> T call(StorageCall<T> action) {
        try {
            return action.run();
        } catch (SdkException e) {
            log.warn("Picture storage call failed: {}", e.getMessage());
            throw ApiException.unavailable("Picture storage is not available right now. Please try again.");
        }
    }

    private static void requireManage(CurrentUser user, UUID restaurantId) {
        if (!RestaurantAccess.canManage(user, restaurantId)) {
            throw ApiException.forbidden("You can only change pictures of your own restaurant");
        }
    }

    private Restaurant restaurant(UUID restaurantId) {
        return restaurants.findById(restaurantId).orElseThrow(() -> ApiException.notFound("Restaurant"));
    }

    private MenuItem item(UUID restaurantId, UUID itemId) {
        return items.findById(itemId)
            .filter(i -> i.getRestaurantId().equals(restaurantId))
            .orElseThrow(() -> ApiException.notFound("Menu item"));
    }
}

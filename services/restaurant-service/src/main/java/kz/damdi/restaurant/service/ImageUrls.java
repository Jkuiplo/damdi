package kz.damdi.restaurant.service;

import java.time.Clock;
import java.util.Map;
import java.util.concurrent.ConcurrentHashMap;
import kz.damdi.restaurant.storage.ImageStorage.PresignedDownload;
import kz.damdi.restaurant.storage.ImageStorage;
import kz.damdi.restaurant.storage.StorageProperties;
import org.springframework.stereotype.Component;

/**
 * Turns a stored picture into the imageUrl the API returns: a presigned GET link (the bucket is
 * private). A link is reused while it still has at least half of its lifetime left, so the same
 * picture keeps the same URL for a while and the browser's cache works across the app's regular
 * refreshes. Every link a client gets is valid for at least half the TTL (30 min by default).
 */
@Component
public class ImageUrls {

    private static final int MAX_CACHED = 10_000;   // a safety cap; a menu platform has far fewer pictures

    private final ImageStorage storage;
    private final StorageProperties props;
    private final Clock clock;
    private final Map<String, PresignedDownload> cache = new ConcurrentHashMap<>();

    public ImageUrls(ImageStorage storage, StorageProperties props, Clock clock) {
        this.storage = storage;
        this.props = props;
        this.clock = clock;
    }

    /** The URL to show: a presigned link for an uploaded picture, else the old external link, else null. */
    public String url(String imageKey, String externalUrl) {
        if (imageKey == null) {
            return externalUrl;
        }
        var freshUntil = clock.instant().plus(props.downloadUrlTtl().dividedBy(2));
        PresignedDownload link = cache.get(imageKey);
        if (link == null || link.expiresAt().isBefore(freshUntil)) {
            if (cache.size() >= MAX_CACHED) {
                cache.clear();
            }
            link = storage.presignDownload(imageKey);
            cache.put(imageKey, link);
        }
        return link.url().toString();
    }
}

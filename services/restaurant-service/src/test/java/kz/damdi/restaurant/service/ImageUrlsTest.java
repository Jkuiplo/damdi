package kz.damdi.restaurant.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import java.net.URI;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import kz.damdi.restaurant.storage.ImageStorage.PresignedDownload;
import kz.damdi.restaurant.storage.ImageStorage;
import kz.damdi.restaurant.storage.StorageProperties;
import org.junit.jupiter.api.Test;

class ImageUrlsTest {

    private static final Instant T0 = Instant.parse("2026-12-09T10:00:00Z");
    private final ImageStorage storage = mock(ImageStorage.class);
    private final StorageProperties props = new StorageProperties("http://minio:9000", "", "us-east-1", "k", "s",
        true, "catalog-images", Duration.ofMinutes(5), Duration.ofHours(1), 5_000_000);

    private ImageUrls at(Instant now) {
        return new ImageUrls(storage, props, Clock.fixed(now, ZoneOffset.UTC));
    }

    @Test
    void withoutAnUploadedPictureTheOldExternalLinkIsReturned() {
        assertThat(at(T0).url(null, "https://example.com/a.jpg")).isEqualTo("https://example.com/a.jpg");
        assertThat(at(T0).url(null, null)).isNull();
    }

    @Test
    void theSameLinkIsReusedForHalfItsLifetimeSoBrowsersCanCacheThePicture() {
        when(storage.presignDownload("images/r/a.jpg")).thenReturn(
            new PresignedDownload(URI.create("/catalog-images/images/r/a.jpg?sig=1"), T0.plus(Duration.ofHours(1))),
            new PresignedDownload(URI.create("/catalog-images/images/r/a.jpg?sig=2"), T0.plus(Duration.ofMinutes(91))));
        ImageUrls urls = at(T0);
        assertThat(urls.url("images/r/a.jpg", null)).isEqualTo("/catalog-images/images/r/a.jpg?sig=1");
        assertThat(urls.url("images/r/a.jpg", "ignored")).isEqualTo("/catalog-images/images/r/a.jpg?sig=1");
    }

    @Test
    void aLinkWithLessThanHalfItsLifetimeLeftIsReplaced() {
        when(storage.presignDownload("images/r/a.jpg")).thenReturn(
            new PresignedDownload(URI.create("/old"), T0.plus(Duration.ofMinutes(25))),
            new PresignedDownload(URI.create("/new"), T0.plus(Duration.ofHours(1))));
        ImageUrls urls = at(T0);
        assertThat(urls.url("images/r/a.jpg", null)).isEqualTo("/old");   // first call: nothing cached yet
        assertThat(urls.url("images/r/a.jpg", null)).isEqualTo("/new");   // 25 min left < 30 min
    }
}

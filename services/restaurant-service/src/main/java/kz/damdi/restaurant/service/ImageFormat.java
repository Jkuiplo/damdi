package kz.damdi.restaurant.service;

import java.util.Arrays;
import java.util.Optional;
import java.util.Set;

/**
 * The picture formats we accept, recognised by their first bytes ("magic numbers"). The
 * Content-Type a browser sends is only what the file name suggests, so the server checks the
 * bytes itself before a picture is shown to anyone.
 */
public enum ImageFormat {
    JPEG("image/jpeg", "jpg"),
    PNG("image/png", "png"),
    WEBP("image/webp", "webp");

    public static final Set<String> CONTENT_TYPES = Set.of("image/jpeg", "image/png", "image/webp");
    /** Enough bytes to tell the formats apart. */
    public static final int HEADER_BYTES = 12;

    private final String contentType;
    private final String extension;

    ImageFormat(String contentType, String extension) {
        this.contentType = contentType;
        this.extension = extension;
    }

    public String contentType() { return contentType; }
    public String extension() { return extension; }

    public static Optional<ImageFormat> detect(byte[] start) {
        if (startsWith(start, 0, 0xFF, 0xD8, 0xFF)) {
            return Optional.of(JPEG);
        }
        if (startsWith(start, 0, 0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A)) {
            return Optional.of(PNG);
        }
        if (startsWith(start, 0, 'R', 'I', 'F', 'F') && startsWith(start, 8, 'W', 'E', 'B', 'P')) {
            return Optional.of(WEBP);
        }
        return Optional.empty();
    }

    private static boolean startsWith(byte[] data, int offset, int... expected) {
        if (data.length < offset + expected.length) {
            return false;
        }
        int[] actual = new int[expected.length];
        for (int i = 0; i < expected.length; i++) {
            actual[i] = data[offset + i] & 0xFF;
        }
        return Arrays.equals(actual, expected);
    }
}

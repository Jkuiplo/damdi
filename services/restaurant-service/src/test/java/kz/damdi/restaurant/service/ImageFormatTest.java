package kz.damdi.restaurant.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.nio.charset.StandardCharsets;
import org.junit.jupiter.api.Test;

class ImageFormatTest {

    private static byte[] bytes(int... values) {
        byte[] b = new byte[values.length];
        for (int i = 0; i < values.length; i++) {
            b[i] = (byte) values[i];
        }
        return b;
    }

    @Test
    void recognisesJpegPngAndWebpByTheirFirstBytes() {
        assertThat(ImageFormat.detect(bytes(0xFF, 0xD8, 0xFF, 0xE0, 0, 0x10))).contains(ImageFormat.JPEG);
        assertThat(ImageFormat.detect(bytes(0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A, 0, 0, 0, 0x0D)))
            .contains(ImageFormat.PNG);
        assertThat(ImageFormat.detect("RIFF\u0010\u0000\u0000\u0000WEBPVP8 ".getBytes(StandardCharsets.ISO_8859_1)))
            .contains(ImageFormat.WEBP);
    }

    @Test
    void refusesAnythingElseEvenWithAnImageName() {
        assertThat(ImageFormat.detect("<svg xmlns=".getBytes(StandardCharsets.US_ASCII))).isEmpty();  // SVG can carry script
        assertThat(ImageFormat.detect("GIF89a......".getBytes(StandardCharsets.US_ASCII))).isEmpty();
        assertThat(ImageFormat.detect("RIFF\u0010\u0000\u0000\u0000WAVE".getBytes(StandardCharsets.ISO_8859_1))).isEmpty();
        assertThat(ImageFormat.detect(bytes(0xFF, 0xD8))).isEmpty();                              // too short
        assertThat(ImageFormat.detect(new byte[0])).isEmpty();
    }
}

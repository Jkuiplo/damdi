import type { PhotoVerifier, Verdict } from "./PhotoVerifier.js";

/**
 * Deterministic stand-in for an AI vision API. It checks what can be checked
 * without AI: the bytes really are an image (by their "magic number", not by the
 * file name or the declared type), and the size is plausible for a photo.
 */
export class MockPhotoVerifier implements PhotoVerifier {
  readonly name = "mock";

  constructor(
    private readonly minBytes = 10 * 1024,
    private readonly maxBytes = 10 * 1024 * 1024,
  ) {}

  async verify(image: Uint8Array): Promise<Verdict> {
    const format = detectFormat(image);
    const details = { format, sizeBytes: image.length };
    if (!format) {
      return { verified: false, confidence: 0.99, reason: "File is not a JPEG, PNG or WebP image", details };
    }
    if (image.length < this.minBytes) {
      return { verified: false, confidence: 0.9, reason: "Image is too small to show the delivery", details };
    }
    if (image.length > this.maxBytes) {
      return { verified: false, confidence: 0.9, reason: "Image is too large", details };
    }
    return { verified: true, confidence: 0.92, reason: "Mock check passed: valid photo", details };
  }
}

/** Identifies an image by its first bytes. */
export function detectFormat(b: Uint8Array): "jpeg" | "png" | "webp" | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b.length >= 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 12) === "WEBP") return "webp";
  return null;
}

function ascii(b: Uint8Array, from: number, to: number): string {
  return String.fromCharCode(...b.subarray(from, to));
}

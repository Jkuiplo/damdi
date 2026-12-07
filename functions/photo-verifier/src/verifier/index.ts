import { MockPhotoVerifier } from "./MockPhotoVerifier.js";
import type { PhotoVerifier } from "./PhotoVerifier.js";

/**
 * Picks the implementation from VERIFIER_PROVIDER. Phase 2 adds "yandex-vision"
 * here (a class calling the Vision API); nothing else changes.
 */
export function createVerifier(provider: string): PhotoVerifier {
  switch (provider) {
    case "mock":
      return new MockPhotoVerifier();
    default:
      throw new Error(`Unknown VERIFIER_PROVIDER: ${provider}`);
  }
}

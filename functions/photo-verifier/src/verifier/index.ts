import { config } from "../config.js";
import { MockPhotoVerifier } from "./MockPhotoVerifier.js";
import type { PhotoVerifier } from "./PhotoVerifier.js";
import { RekognitionPhotoVerifier } from "./RekognitionPhotoVerifier.js";

/**
 * Picks the implementation from VERIFIER_PROVIDER. Yandex Cloud adds "yandex-vision"
 * here (a class calling the Vision API); nothing else changes.
 */
export function createVerifier(provider: string): PhotoVerifier {
  switch (provider) {
    case "mock":
      return new MockPhotoVerifier();
    case "rekognition":
      return new RekognitionPhotoVerifier(config.rekognition.labels, config.rekognition.minConfidence);
    default:
      throw new Error(`Unknown VERIFIER_PROVIDER: ${provider}`);
  }
}

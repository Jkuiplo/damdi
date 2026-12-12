// The AI check sits behind this interface. Locally: MockPhotoVerifier.
// In the cloud: an implementation calling Yandex Vision (or AWS Rekognition),
// chosen by VERIFIER_PROVIDER ("rekognition" on AWS). The handler never knows which one runs.

export interface Verdict {
  verified: boolean;
  /** 0..1, how sure the verifier is. */
  confidence: number;
  /** Short human-readable explanation, shown to the courier on rejection. */
  reason: string;
  /** Extra details from the provider (labels, sizes...), saved in the result JSON. */
  details?: Record<string, unknown>;
}

export interface PhotoVerifier {
  readonly name: string;
  /** `source`: where the photo lies, for verifiers that can read it there themselves. */
  verify(image: Uint8Array, contentType: string | undefined, source?: { bucket: string; key: string }): Promise<Verdict>;
}

import { config } from "./config.js";
import { parseStorageEvent, type StoredObject } from "./events.js";
import { log } from "./log.js";
import { download, putJson } from "./storage.js";
import { serviceToken } from "./token.js";
import { createVerifier } from "./verifier/index.js";

const verifier = createVerifier(config.verifierProvider);

/**
 * The function itself: storage event in, verification result out.
 * In the cloud this is the entry point the Object Storage trigger calls; locally
 * local-server.ts calls it for each MinIO webhook.
 *
 * For each uploaded photo:
 *  1. download it from raw-uploads
 *  2. ask the PhotoVerifier (mock now, Vision API later)
 *  3. save the full result as JSON in processed-data
 *  4. report the verdict to courier-service, which marks the order DELIVERED if verified
 *
 * Throws on failure so the caller can retry (storage events are retried, and
 * courier-service ignores a second result for the same photo).
 */
export async function handler(event: unknown): Promise<{ processed: number }> {
  const objects = parseStorageEvent(event).filter((o) => o.key.startsWith("deliveries/"));
  for (const object of objects) {
    await processPhoto(object);
  }
  return { processed: objects.length };
}

async function processPhoto({ bucket, key }: StoredObject): Promise<void> {
  const started = Date.now();
  const { bytes, contentType } = await download(bucket, key);
  const verdict = await verifier.verify(bytes, contentType);

  const resultKey = `verifications/${key}.json`;
  await putJson(config.s3.processedBucket, resultKey, {
    source: { bucket, key },
    verifier: verifier.name,
    checkedAt: new Date().toISOString(),
    ...verdict,
  });

  const res = await fetch(`${config.courierServiceUrl}/internal/photos/result`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${serviceToken(config.jwtSecret, config.jwtIssuer)}`,
    },
    body: JSON.stringify({
      objectKey: key,
      verified: verdict.verified,
      confidence: verdict.confidence,
      reason: verdict.reason,
      resultKey,
    }),
    signal: AbortSignal.timeout(5000),
  });
  if (res.status === 404) {
    // Not a photo courier-service asked for (e.g. uploaded by hand): nothing to retry.
    log("WARN", "Photo unknown to courier-service, result not recorded", { key });
    return;
  }
  if (!res.ok) {
    throw new Error(`courier-service answered ${res.status} for ${key}`);
  }
  log("INFO", "Photo checked", { key, verified: verdict.verified, verifier: verifier.name, ms: Date.now() - started });
}

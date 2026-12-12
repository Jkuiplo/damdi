import { config } from "./config.js";
import { parseStorageEvent, type StoredObject } from "./events.js";
import { log } from "./log.js";
import { createSink } from "./sink.js";
import { download, putJson } from "./storage.js";
import { createVerifier } from "./verifier/index.js";

const verifier = createVerifier(config.verifierProvider);
const sink = createSink(config.resultSink);

/**
 * The function itself: storage event in, verification result out.
 * On AWS this is the Lambda entry point ("handler.handler"), called by the S3 trigger;
 * locally local-server.ts calls it for each MinIO webhook. Both send the same S3-style event.
 *
 * For each uploaded photo:
 *  1. download it from raw-uploads
 *  2. ask the PhotoVerifier (mock locally, Amazon Rekognition on AWS)
 *  3. save the full result as JSON in processed-data
 *  4. hand the verdict to courier-service (HTTP locally, a queue on AWS), which marks the
 *     order DELIVERED if verified
 *
 * Throws on failure so the caller can retry (Lambda retries twice, MinIO keeps retrying;
 * courier-service ignores a second result for the same photo).
 */
export async function handler(event: unknown): Promise<{ processed: number }> {
  const objects = parseStorageEvent(event).filter((o) => o.key.startsWith("deliveries/"));
  for (const object of objects) {
    await processPhoto(object);
  }
  return { processed: objects.length };
}

async function processPhoto(source: StoredObject): Promise<void> {
  const started = Date.now();
  const { bytes, contentType } = await download(source.bucket, source.key);
  const verdict = await verifier.verify(bytes, contentType, source);

  const resultKey = `verifications/${source.key}.json`;
  await putJson(config.s3.processedBucket, resultKey, {
    source,
    verifier: verifier.name,
    checkedAt: new Date().toISOString(),
    ...verdict,
  });

  await sink.send({
    objectKey: source.key,
    verified: verdict.verified,
    confidence: verdict.confidence,
    reason: verdict.reason,
    resultKey,
  });
  log("INFO", "Photo checked", {
    key: source.key,
    verified: verdict.verified,
    confidence: verdict.confidence,
    verifier: verifier.name,
    sink: sink.name,
    ms: Date.now() - started,
  });
}

// Storage events arrive in different shapes depending on who sends them.
// We turn each into the same simple list of {bucket, key}.

export interface StoredObject {
  bucket: string;
  key: string;
}

/** S3 event "Records" format: AWS S3 sends it to Lambda, MinIO copies it for its webhooks. */
interface MinioEvent {
  Records?: { s3?: { bucket?: { name?: string }; object?: { key?: string } } }[];
}

/** Yandex Cloud Object Storage trigger (phase 2). */
interface YandexEvent {
  messages?: { details?: { bucket_id?: string; object_id?: string } }[];
}

export function parseStorageEvent(body: unknown): StoredObject[] {
  const minio = body as MinioEvent;
  if (Array.isArray(minio.Records)) {
    return minio.Records.flatMap((r) => {
      const bucket = r.s3?.bucket?.name;
      const rawKey = r.s3?.object?.key;
      // S3-style events URL-encode the key ("+" for spaces).
      return bucket && rawKey ? [{ bucket, key: decodeURIComponent(rawKey.replace(/\+/g, " ")) }] : [];
    });
  }
  const yandex = body as YandexEvent;
  if (Array.isArray(yandex.messages)) {
    return yandex.messages.flatMap((m) => {
      const bucket = m.details?.bucket_id;
      const key = m.details?.object_id;
      return bucket && key ? [{ bucket, key }] : [];
    });
  }
  return [];
}

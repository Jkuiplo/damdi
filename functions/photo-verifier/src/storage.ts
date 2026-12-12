import { GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import { config } from "./config.js";

// The S3 SDK works with MinIO, Yandex Object Storage and AWS S3; only the endpoint differs.
// No key configured (AWS Lambda): the SDK uses the function's IAM role.
const s3 = new S3Client({
  endpoint: config.s3.endpoint,
  region: config.s3.region,
  forcePathStyle: config.s3.endpoint ? config.s3.forcePathStyle : false,
  credentials:
    config.s3.accessKeyId && config.s3.secretAccessKey
      ? { accessKeyId: config.s3.accessKeyId, secretAccessKey: config.s3.secretAccessKey }
      : undefined,
});

export async function download(bucket: string, key: string): Promise<{ bytes: Uint8Array; contentType?: string }> {
  const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
  if (!res.Body) {
    throw new Error(`Empty object ${bucket}/${key}`);
  }
  return { bytes: await res.Body.transformToByteArray(), contentType: res.ContentType };
}

export async function putJson(bucket: string, key: string, value: unknown): Promise<void> {
  await s3.send(
    new PutObjectCommand({ Bucket: bucket, Key: key, Body: JSON.stringify(value, null, 2), ContentType: "application/json" }),
  );
}

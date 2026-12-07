import { test } from "node:test";
import assert from "node:assert/strict";
import { MockPhotoVerifier, detectFormat } from "../src/verifier/MockPhotoVerifier.js";
import { parseStorageEvent } from "../src/events.js";
import { serviceToken } from "../src/token.js";
import { createHmac } from "node:crypto";

const jpeg = (size: number) => {
  const b = new Uint8Array(size);
  b.set([0xff, 0xd8, 0xff, 0xe0]);
  return b;
};

test("detects formats by magic bytes", () => {
  assert.equal(detectFormat(jpeg(10)), "jpeg");
  assert.equal(detectFormat(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "png");
  assert.equal(detectFormat(new TextEncoder().encode("RIFF1234WEBPVP8 ")), "webp");
  assert.equal(detectFormat(new TextEncoder().encode("hello world")), null);
});

test("mock accepts a real-sized JPEG", async () => {
  const v = await new MockPhotoVerifier().verify(jpeg(50_000));
  assert.equal(v.verified, true);
});

test("mock rejects non-images and tiny images", async () => {
  const notImage = await new MockPhotoVerifier().verify(new Uint8Array(50_000));
  assert.equal(notImage.verified, false);
  assert.match(notImage.reason, /not a JPEG/);
  const tiny = await new MockPhotoVerifier().verify(jpeg(500));
  assert.equal(tiny.verified, false);
  assert.match(tiny.reason, /too small/);
});

test("parses MinIO and Yandex storage events into bucket/key", () => {
  const minio = { Records: [{ s3: { bucket: { name: "raw-uploads" }, object: { key: "deliveries/o/p%201.jpg" } } }] };
  assert.deepEqual(parseStorageEvent(minio), [{ bucket: "raw-uploads", key: "deliveries/o/p 1.jpg" }]);
  const yandex = { messages: [{ details: { bucket_id: "raw-uploads", object_id: "deliveries/o/p.jpg" } }] };
  assert.deepEqual(parseStorageEvent(yandex), [{ bucket: "raw-uploads", key: "deliveries/o/p.jpg" }]);
  assert.deepEqual(parseStorageEvent({ unrelated: true }), []);
});

test("service token is a valid HS256 JWT with role SERVICE", () => {
  const token = serviceToken("s3cret", "damdi");
  const [h, p, s] = token.split(".");
  assert.equal(s, createHmac("sha256", "s3cret").update(`${h}.${p}`).digest("base64url"));
  const payload = JSON.parse(Buffer.from(p, "base64url").toString());
  assert.equal(payload.role, "SERVICE");
  assert.equal(payload.iss, "damdi");
  assert.ok(payload.exp > payload.iat);
});

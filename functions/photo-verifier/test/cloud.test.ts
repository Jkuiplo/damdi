import { test } from "node:test";
import assert from "node:assert/strict";
import { parseStorageEvent } from "../src/events.js";
import { decide, RekognitionPhotoVerifier } from "../src/verifier/RekognitionPhotoVerifier.js";
import { SqsSink } from "../src/sink.js";

const DELIVERY = ["package", "box", "bag", "food", "door"];

test("parses a real AWS S3 -> Lambda event (key URL-encoded)", () => {
  const event = {
    Records: [{
      eventVersion: "2.1", eventSource: "aws:s3", awsRegion: "ap-southeast-2", eventName: "ObjectCreated:Put",
      s3: {
        s3SchemaVersion: "1.0", configurationId: "photo-verifier",
        bucket: { name: "damdi-raw-uploads-123", arn: "arn:aws:s3:::damdi-raw-uploads-123" },
        object: { key: "deliveries/9b2c/4f1a+photo%281%29.jpg", size: 123456, eTag: "abc" },
      },
    }],
  };
  assert.deepEqual(parseStorageEvent(event), [{ bucket: "damdi-raw-uploads-123", key: "deliveries/9b2c/4f1a photo(1).jpg" }]);
});

test("verified when a delivery label (or its parent) is seen confidently enough", () => {
  const v = decide(
    [
      { Name: "Person", Confidence: 99 },
      { Name: "Pizza", Confidence: 91.234, Parents: [{ Name: "Food" }] },
    ],
    DELIVERY,
    70,
  );
  assert.equal(v.verified, true);
  assert.equal(v.confidence, 0.91);
  assert.match(v.reason, /Pizza \(91.2%\)/);
});

test("rejected when only unrelated or unsure labels are seen, with what was seen", () => {
  const v = decide([{ Name: "Wall", Confidence: 98 }, { Name: "Box", Confidence: 55 }], DELIVERY, 70);
  assert.equal(v.verified, false);
  assert.match(v.reason, /seen: Wall, Box/);
  assert.deepEqual((v.details as { labels: unknown[] }).labels.length, 2);
});

test("rekognition verifier: no AI call for non-images; small photos sent inline, big ones by S3 reference", async () => {
  const sent: any[] = [];
  const client = { send: async (cmd: any) => { sent.push(cmd.input); return { Labels: [{ Name: "Box", Confidence: 95 }] }; } };
  const v = new RekognitionPhotoVerifier(DELIVERY, 70, client as any);

  const notImage = await v.verify(new Uint8Array(1000), undefined);
  assert.equal(notImage.verified, false);
  assert.equal(sent.length, 0);

  const jpeg = (size: number) => { const b = new Uint8Array(size); b.set([0xff, 0xd8, 0xff, 0xe0]); return b; };
  assert.equal((await v.verify(jpeg(50_000), "image/jpeg")).verified, true);
  assert.ok(sent[0].Image.Bytes);
  await v.verify(jpeg(6 * 1024 * 1024), "image/jpeg", { bucket: "b", key: "deliveries/x.jpg" });
  assert.deepEqual(sent[1].Image, { S3Object: { Bucket: "b", Name: "deliveries/x.jpg" } });
});

test("sqs sink sends the result as the message body", async () => {
  const sent: any[] = [];
  const sink = new SqsSink("https://sqs.example/q", { send: async (cmd: any) => { sent.push(cmd.input); return {}; } } as any);
  await sink.send({ objectKey: "deliveries/o/p.jpg", verified: true, confidence: 0.9, reason: "ok", resultKey: "verifications/x.json" });
  assert.equal(sent[0].QueueUrl, "https://sqs.example/q");
  assert.deepEqual(JSON.parse(sent[0].MessageBody), {
    objectKey: "deliveries/o/p.jpg", verified: true, confidence: 0.9, reason: "ok", resultKey: "verifications/x.json",
  });
});

test("rekognition verifier: an unreadable picture is a rejection, other errors are retried", async () => {
  const jpeg = new Uint8Array(50_000); jpeg.set([0xff, 0xd8, 0xff, 0xe0]);
  const failing = (name: string) => ({ send: async () => { throw Object.assign(new Error(name), { name }); } });

  const bad = await new RekognitionPhotoVerifier(DELIVERY, 70, failing("InvalidImageFormatException") as any).verify(jpeg, "image/jpeg");
  assert.equal(bad.verified, false);
  assert.match(bad.reason, /could not be read/);

  await assert.rejects(
    new RekognitionPhotoVerifier(DELIVERY, 70, failing("ThrottlingException") as any).verify(jpeg, "image/jpeg"),
    /ThrottlingException/,
  );
});

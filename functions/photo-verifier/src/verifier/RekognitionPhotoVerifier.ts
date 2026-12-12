import { DetectLabelsCommand, RekognitionClient, type Label } from "@aws-sdk/client-rekognition";
import { detectFormat } from "./MockPhotoVerifier.js";
import type { PhotoVerifier, Verdict } from "./PhotoVerifier.js";

/** Rekognition accepts at most 5 MB sent directly; bigger photos it reads from S3 itself. */
const MAX_INLINE_BYTES = 5 * 1024 * 1024;
/** Rekognition's answers for "this is not a picture I can read". */
const UNREADABLE = new Set(["InvalidImageFormatException", "ImageTooLargeException", "InvalidS3ObjectException"]);

/**
 * The AI check on AWS: Amazon Rekognition's DetectLabels, a ready-made image recognition
 * model. It returns what it sees in the photo ("Box 97%", "Door 88%", "Person 99%"...).
 * The photo passes when one of the delivery labels (config: DELIVERY_LABELS) is there with
 * at least DELIVERY_MIN_CONFIDENCE percent. Rekognition also returns each label's parents
 * ("Pizza" -> "Food"), so a list of general labels is enough.
 */
export class RekognitionPhotoVerifier implements PhotoVerifier {
  readonly name = "rekognition";

  constructor(
    private readonly deliveryLabels: string[],
    private readonly minConfidence: number,
    private readonly client: Pick<RekognitionClient, "send"> = new RekognitionClient({}),
  ) {}

  async verify(image: Uint8Array, _contentType: string | undefined, source?: { bucket: string; key: string }): Promise<Verdict> {
    // Cheap checks first: don't pay for an AI call on something that is not a photo.
    const format = detectFormat(image);
    if (format !== "jpeg" && format !== "png") {
      return { verified: false, confidence: 0.99, reason: "Only JPEG and PNG photos can be checked", details: { format } };
    }
    const inline = image.length <= MAX_INLINE_BYTES;
    if (!inline && !source) {
      return { verified: false, confidence: 0.9, reason: "Image is too large", details: { sizeBytes: image.length } };
    }

    let labels: Label[];
    try {
      const res = await this.client.send(
        new DetectLabelsCommand({
          Image: inline ? { Bytes: image } : { S3Object: { Bucket: source!.bucket, Name: source!.key } },
          MaxLabels: 25,
          MinConfidence: 50, // ask for more than we need, so the result JSON shows what was seen
        }),
      );
      labels = res.Labels ?? [];
    } catch (err) {
      // A file that starts like a JPEG/PNG but isn't a readable picture (corrupt, truncated):
      // that's a verdict, not a failure. Throwing would make Lambda retry pointlessly and leave
      // the courier waiting forever. Other errors (throttling, network) still throw and retry.
      const name = (err as { name?: string }).name ?? "";
      if (UNREADABLE.has(name)) {
        return { verified: false, confidence: 0.99, reason: "The photo could not be read", details: { error: name } };
      }
      throw err;
    }
    return decide(labels, this.deliveryLabels, this.minConfidence);
  }
}

/** The decision, separate from the AWS call so it can be tested without AWS. */
export function decide(labels: Label[], deliveryLabels: string[], minConfidence: number): Verdict {
  const wanted = new Set(deliveryLabels.map((l) => l.toLowerCase()));
  const seen = labels.map((l) => ({ name: l.Name ?? "?", confidence: round(l.Confidence ?? 0) }));
  const matches = labels
    .filter((l) => (l.Confidence ?? 0) >= minConfidence)
    .filter((l) => [l.Name, ...(l.Parents ?? []).map((p) => p.Name)].some((n) => n && wanted.has(n.toLowerCase())))
    .sort((a, b) => (b.Confidence ?? 0) - (a.Confidence ?? 0));
  const details = { labels: seen, minConfidence };

  if (matches.length === 0) {
    const top = seen.slice(0, 3).map((l) => l.name).join(", ") || "nothing recognizable";
    return {
      verified: false,
      confidence: round((labels[0]?.Confidence ?? 50) / 100, 2),
      // The app shows "Photo rejected: <reason>. Please take another one."
      reason: `No order visible in the photo (seen: ${top})`,
      details,
    };
  }
  const best = matches[0];
  return {
    verified: true,
    confidence: round((best.Confidence ?? 0) / 100, 2),
    reason: `Delivery visible: ${best.Name} (${round(best.Confidence ?? 0)}%)`,
    details,
  };
}

function round(n: number, digits = 1): number {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

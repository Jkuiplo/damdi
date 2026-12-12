// All configuration comes from environment variables (12-factor).
// Settings only one setup needs are read lazily (functions below), so the AWS Lambda
// (no webhook, no courier URL) and the local server (no queue) each need only their own.

export function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var ${name}`);
  }
  return value;
}

const optional = (name: string): string | undefined => process.env[name] || undefined;

export const config = {
  port: Number(process.env.PORT ?? 8090),
  verifierProvider: process.env.VERIFIER_PROVIDER ?? "mock",
  /** Where the verdict goes: "http" = POST to courier-service (local), "sqs" = a queue (AWS). */
  resultSink: process.env.RESULT_SINK ?? "http",
  jwtIssuer: process.env.JWT_ISSUER ?? "damdi",
  s3: {
    /** Empty on AWS: the SDK's own S3 address for the region. */
    endpoint: optional("S3_ENDPOINT"),
    region: process.env.S3_REGION ?? process.env.AWS_REGION ?? "us-east-1",
    /** Empty on AWS: the function's IAM role (the SDK finds it by itself). */
    accessKeyId: optional("S3_ACCESS_KEY"),
    secretAccessKey: optional("S3_SECRET_KEY"),
    forcePathStyle: (process.env.S3_PATH_STYLE ?? "true") === "true",
    processedBucket: process.env.S3_BUCKET_PROCESSED ?? "processed-data",
  },
  rekognition: {
    /** Labels that count as "a delivered order is in the photo" (comma-separated, any case). */
    labels: (process.env.DELIVERY_LABELS ??
      "Package,Box,Cardboard,Carton,Bag,Paper Bag,Shopping Bag,Plastic Bag,Food,Meal,Lunch,Dish,Pizza,Burger,Bread,Takeout,Door,Doormat,Parcel")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
    /** How sure Rekognition must be about such a label, 0..100. */
    minConfidence: Number(process.env.DELIVERY_MIN_CONFIDENCE ?? 70),
  },
};

/** Shared secret MinIO sends with webhook calls (local server only). */
export const webhookToken = () => required("WEBHOOK_TOKEN");
/** HTTP sink only. */
export const courierServiceUrl = () => required("COURIER_SERVICE_URL");
export const jwtSecret = () => required("JWT_SECRET");
/** SQS sink only. */
export const resultsQueueUrl = () => required("RESULTS_QUEUE_URL");

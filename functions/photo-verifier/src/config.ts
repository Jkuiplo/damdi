// All configuration comes from environment variables (12-factor).

function required(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required env var ${name}`);
  }
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 8090),
  /** Shared secret MinIO sends in the Authorization header of webhook calls. */
  webhookToken: required("WEBHOOK_TOKEN"),
  verifierProvider: process.env.VERIFIER_PROVIDER ?? "mock",
  courierServiceUrl: required("COURIER_SERVICE_URL"),
  jwtSecret: required("JWT_SECRET"),
  jwtIssuer: process.env.JWT_ISSUER ?? "damdi",
  s3: {
    endpoint: required("S3_ENDPOINT"),
    region: process.env.S3_REGION ?? "us-east-1",
    accessKeyId: required("S3_ACCESS_KEY"),
    secretAccessKey: required("S3_SECRET_KEY"),
    forcePathStyle: (process.env.S3_PATH_STYLE ?? "true") === "true",
    processedBucket: process.env.S3_BUCKET_PROCESSED ?? "processed-data",
  },
};

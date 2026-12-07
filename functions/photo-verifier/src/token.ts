import { createHmac } from "node:crypto";

/**
 * A short-lived HS256 JWT with role SERVICE, signed with the same JWT_SECRET as
 * the Java services. Written with node:crypto only (a JWT is just
 * base64url(header).base64url(payload).base64url(hmac)), so there is no extra dependency.
 */
export function serviceToken(secret: string, issuer: string, ttlSeconds = 60): string {
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(
    JSON.stringify({ iss: issuer, sub: "photo-verifier", role: "SERVICE", iat: now, exp: now + ttlSeconds }),
  );
  const signature = createHmac("sha256", secret).update(`${header}.${payload}`).digest("base64url");
  return `${header}.${payload}.${signature}`;
}

function b64url(text: string): string {
  return Buffer.from(text, "utf8").toString("base64url");
}

import { expect, type APIRequestContext } from "@playwright/test";

export const PASSWORD = "demo1234";
export const TANDYR = "11111111-0000-4000-8000-000000000001";   // restaurant A
export const PLOV = "11111111-0000-4000-8000-000000000002";     // restaurant B

/** A point in Astana about 2 km from Tandyr & Co (inside the delivery radius). */
export const HOME = { latitude: 51.1500, longitude: 71.4300 };

/**
 * Logs in through the gateway and returns the token. The gateway allows ~30 logins a minute
 * per IP (brute-force protection); when a test run goes over that, wait like a real client would.
 */
export async function login(api: APIRequestContext, email: string): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    const res = await api.post("/api/auth/login", { data: { email, password: PASSWORD } });
    if (res.status() === 429 && attempt < LOGIN_ATTEMPTS) {
      await sleep(LOGIN_RETRY_MS);
      continue;
    }
    expect(res.status(), `login ${email}`).toBe(200);
    return (await res.json()).token;
  }
}

export const LOGIN_ATTEMPTS = 20;
export const LOGIN_RETRY_MS = 3_000;   // the limit refills one login every 2 s
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

/** Any non-empty file starting with the JPEG magic bytes passes the mock verifier (10 KB .. 10 MB). */
export function fakeJpeg(): Buffer {
  return Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(40_000)]);
}

/** Same as the UI: the first 8 characters, upper case. */
export const shortId = (id: string) => id.slice(0, 8).toUpperCase();

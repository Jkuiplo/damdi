import { expect, type APIRequestContext, type Browser } from "@playwright/test";

export const PASSWORD = "demo1234";
export const TANDYR = "11111111-0000-4000-8000-000000000001";   // restaurant A
export const PLOV = "11111111-0000-4000-8000-000000000002";     // restaurant B

/** A point in Astana about 2 km from Tandyr & Co (inside the delivery radius). */
export const HOME = { latitude: 51.1500, longitude: 71.4300 };

/**
 * POST /api/auth/login. The gateway allows ~30 logins a minute per IP (brute-force protection);
 * when a test run goes over that, wait like a real client would. An account lock is a different
 * 429 ("Too many wrong passwords") and is returned as it is, because tests check it.
 */
export async function postLogin(api: APIRequestContext, email: string, password: string) {
  for (let attempt = 1; ; attempt++) {
    const res = await api.post("/api/auth/login", { data: { email, password } });
    const rateLimited = res.status() === 429 && (await res.text()).includes("Too many login attempts");
    if (!rateLimited || attempt >= LOGIN_ATTEMPTS) {
      return res;
    }
    await sleep(LOGIN_RETRY_MS);
  }
}

/** Logs in through the gateway and returns the token. */
export async function login(api: APIRequestContext, email: string): Promise<string> {
  const res = await postLogin(api, email, PASSWORD);
  expect(res.status(), `login ${email}`).toBe(200);
  return (await res.json()).token;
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

/**
 * Logs in through the login page in a new browser context and waits until the app has
 * opened (or the "set a new password" screen, which also has a Log out button).
 */
export async function signIn(browser: Browser, email: string,
                             opts: { password?: string; geolocation?: { latitude: number; longitude: number } } = {}) {
  const context = await browser.newContext({
    geolocation: opts.geolocation,
    permissions: opts.geolocation ? ["geolocation"] : [],
  });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(opts.password ?? PASSWORD);
  for (let attempt = 1; ; attempt++) {   // same rate-limit handling as login()
    await page.getByRole("button", { name: "Log in" }).click();
    const tooMany = page.getByText(/Too many login attempts/);
    await expect(tooMany.or(page.getByRole("button", { name: "Log out" }))).toBeVisible();
    if (!(await tooMany.isVisible()) || attempt >= LOGIN_ATTEMPTS) {
      break;
    }
    await sleep(LOGIN_RETRY_MS);
  }
  await page.waitForURL((url) => !url.pathname.startsWith("/login"));
  return page;
}

import { expect, test, type APIRequestContext } from "@playwright/test";
import { bearer, login, PASSWORD, postLogin, signIn, TANDYR } from "./helpers";

/**
 * Phase 1: accounts and admin basics. Every test works on its own throwaway customer,
 * created here through the admin API, so locking or resetting never touches the demo
 * accounts. At the end they are blocked (there is no delete), which keeps them out of the way.
 */
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36);
let api: APIRequestContext;
let admin = "";
const created: string[] = [];

test.beforeAll(async ({ playwright, baseURL }) => {
  api = await playwright.request.newContext({ baseURL, ignoreHTTPSErrors: true });
  admin = await login(api, "admin@damdi.kz");
});

test.afterAll(async () => {
  for (const id of created) {
    await api.patch(`/api/admin/users/${id}`, { headers: bearer(admin), data: { enabled: false } });
  }
  await api.dispose();
});

/** A new customer with the demo password; returns id and email. */
async function newCustomer(name: string) {
  const email = `e2e-${run}-${name}@test.damdi.kz`;
  const res = await api.post("/api/admin/users", {
    headers: bearer(admin),
    data: { email, password: PASSWORD, fullName: `E2E ${name}`, role: "CUSTOMER" },
  });
  expect(res.status()).toBe(201);
  const id = (await res.json()).id as string;
  created.push(id);
  return { id, email };
}

const loginStatus = async (email: string, password: string) => (await postLogin(api, email, password)).status();

test("admin resets a password; the user must set a new one before anything else", async ({ browser }) => {
  const user = await newCustomer("reset");

  // admin: Users -> Reset password -> the temporary password is shown once
  const adminPage = await signIn(browser, "admin@damdi.kz");
  await adminPage.goto("/admin/users");
  await adminPage.getByRole("row", { name: user.email }).getByRole("button", { name: "Reset password" }).click();
  await adminPage.getByRole("dialog").getByRole("button", { name: "Reset password" }).click();
  const temporary = (await adminPage.getByLabel("Temporary password", { exact: true }).textContent())!.trim();
  expect(temporary).toMatch(/^[A-Za-z2-9]{12}$/);
  await adminPage.getByRole("button", { name: "Done" }).click();
  await expect(adminPage.getByRole("row", { name: user.email })).toContainText("New password due");
  expect(await loginStatus(user.email, PASSWORD)).toBe(401);           // the old password is gone

  // user: logging in with it opens "Set a new password", and every other page leads back there
  const page = await signIn(browser, user.email, { password: temporary });
  await expect(page).toHaveURL(/\/set-password$/);
  await page.goto("/orders");
  await expect(page).toHaveURL(/\/set-password$/);
  await page.getByLabel("New password", { exact: true }).fill("my-own-password-1");
  await page.getByLabel("Repeat the new password").fill("my-own-password-1");
  await page.getByRole("button", { name: "Save and continue" }).click();
  await expect(page).toHaveURL(/\/restaurants$/);

  expect(await loginStatus(user.email, temporary)).toBe(401);           // the temporary one is gone too
  expect(await loginStatus(user.email, "my-own-password-1")).toBe(200);

  const audit = await (await api.get(`/api/admin/audit?targetId=${user.id}`, { headers: bearer(admin) })).json();
  expect(audit.content.map((e: { action: string }) => e.action))
    .toEqual(["PASSWORD_CHANGED", "PASSWORD_RESET", "USER_CREATED"]);
});

test("a temporary-password token can only read itself and set a password (all services)", async () => {
  const user = await newCustomer("temp");
  const reset = await api.post(`/api/admin/users/${user.id}/reset-password`, { headers: bearer(admin) });
  const temporary = (await reset.json()).temporaryPassword;
  expect(await loginStatus(user.email, PASSWORD)).toBe(401);             // the demo password no longer works
  const res = await postLogin(api, user.email, temporary);
  const tempToken = (await res.json()).token;
  const status = async (method: "GET" | "PUT" | "PATCH", path: string, data?: unknown) =>
    (await api.fetch(path, { method, data, headers: bearer(tempToken) })).status();

  expect(await status("GET", "/api/auth/me")).toBe(200);
  expect(await status("GET", "/api/orders/my")).toBe(403);                         // order-service
  expect(await status("GET", "/api/routes?fromLat=51.1&fromLng=71.4&toLat=51.2&toLng=71.5")).toBe(403);   // courier-service
  expect(await status("PATCH", "/api/auth/me", { phone: "+77010000000" })).toBe(403);
});

test("blocking ends the user's session at once and the login says why", async ({ browser }) => {
  const user = await newCustomer("block");
  const token = await login(api, user.email);
  expect((await api.get("/api/orders/my", { headers: bearer(token) })).status()).toBe(200);

  const adminPage = await signIn(browser, "admin@damdi.kz");
  await adminPage.goto("/admin/users");
  const row = adminPage.getByRole("row", { name: user.email });
  await row.getByRole("button", { name: "Block" }).click();
  await expect(row).toContainText("Blocked");

  expect((await api.get("/api/orders/my", { headers: bearer(token) })).status()).toBe(401);   // same token, now dead

  const page = await (await browser.newContext()).newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(user.email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Log in" }).click();
  await expect(page.getByText("This account is blocked")).toBeVisible();

  await row.getByRole("button", { name: "Unblock" }).click();
  await expect(row).not.toContainText("Blocked");
  expect(await loginStatus(user.email, PASSWORD)).toBe(200);
});

test("five wrong passwords lock the account; an admin reset lifts the lock", async () => {
  const user = await newCustomer("lock");
  for (let i = 1; i <= 5; i++) {
    expect(await loginStatus(user.email, "wrong-password"), `attempt ${i}`).toBe(401);
  }
  expect(await loginStatus(user.email, PASSWORD)).toBe(429);           // even the right password, for now

  const users = await (await api.get("/api/admin/users?role=CUSTOMER", { headers: bearer(admin) })).json();
  expect(users.find((u: { id: string }) => u.id === user.id).lockedUntil).not.toBeNull();
  const audit = await (await api.get(`/api/admin/audit?targetId=${user.id}&action=ACCOUNT_LOCKED`, { headers: bearer(admin) })).json();
  expect(audit.content[0].actorRole).toBe("SYSTEM");

  const reset = await api.post(`/api/admin/users/${user.id}/reset-password`, { headers: bearer(admin) });
  expect(await loginStatus(user.email, (await reset.json()).temporaryPassword)).toBe(200);
});

test("everyone edits their own profile and password on the Account page", async ({ browser }) => {
  const user = await newCustomer("account");
  const page = await signIn(browser, user.email);
  await page.getByRole("link", { name: "Account" }).click();

  await page.getByLabel("Phone").fill("+77019998877");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect(page.getByRole("status")).toHaveText("Saved.");
  await page.reload();
  await expect(page.getByLabel("Phone")).toHaveValue("+77019998877");

  await page.getByLabel("Current password").fill("not-my-password");
  await page.getByLabel("New password", { exact: true }).fill("another-pass-1");
  await page.getByLabel("Repeat the new password").fill("another-pass-1");
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByText("The current password is not correct")).toBeVisible();

  await page.getByLabel("Current password").fill(PASSWORD);
  await page.getByRole("button", { name: "Change password" }).click();
  await expect(page.getByRole("status")).toHaveText("Password changed.");
  expect(await loginStatus(user.email, "another-pass-1")).toBe(200);
});

test("owner creates kitchen staff scoped to their own restaurant", async ({ browser }) => {
  const email = `e2e-${run}-staff@test.damdi.kz`;
  const page = await signIn(browser, "owner@damdi.kz");
  await page.goto("/owner/restaurant");
  await page.getByRole("button", { name: "My team" }).click();
  const team = page.getByRole("dialog");
  await team.getByLabel("Full name").fill("Kitchen staff");
  await team.getByLabel("Email").fill(email);
  await team.getByRole("button", { name: "Add staff member" }).click();
  const temporary = (await team.getByLabel("Temporary password", { exact: true }).textContent())!.trim();
  const res = await postLogin(api, email, temporary);
  expect(res.status()).toBe(200);
  const { user, token } = await res.json();
  created.push(user.id);
  expect(user).toMatchObject({ restaurantId: TANDYR, role: "RESTAURANT_STAFF", mustChangePassword: true });
  await expect(team.getByText(email, { exact: true })).toBeVisible();
  const other = await login(api, "owner2@damdi.kz");
  const others = await api.get("/api/auth/staff", { headers: bearer(other) });
  expect(others.status()).toBe(200);
  expect(await others.text()).not.toContain(email);
  const change = await api.post("/api/auth/password", { headers: bearer(token), data: { newPassword: PASSWORD } });
  expect(change.status()).toBe(200);
  const kitchen = await api.get(`/api/orders/restaurant/${TANDYR}?active=true`, {
    headers: bearer((await change.json()).token),
  });
  expect(kitchen.status()).toBe(200);
  await page.context().close();
});

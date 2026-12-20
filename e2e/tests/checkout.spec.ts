import { randomUUID } from "node:crypto";
import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { bearer, login, PASSWORD, shortId, signIn } from "./helpers";

/**
 * Checkout: structured address, phone, payment method, the server's fee and total shown before
 * confirming, and who sees the phone afterwards. Runs on a throwaway restaurant, owner, customer
 * and courier, so the demo data and the other tests are untouched.
 */
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36);
const NEAR = { latitude: 51.155, longitude: 71.425 };   // about 0.7 km from the restaurant below
let api: APIRequestContext;
const token: Record<string, string> = {};
const people: { id: string; email: string; role: string }[] = [];
let rid = "";
let categoryId = "";
let soup = "";

test.beforeAll(async ({ playwright, baseURL }) => {
  api = await playwright.request.newContext({ baseURL, ignoreHTTPSErrors: true });
  token.admin = await login(api, "admin@damdi.kz");
  const restaurant = await api.post("/api/restaurants", {
    headers: bearer(token.admin),
    data: { name: `E2E Checkout ${run}`, cuisine: "Test", address: "Kenesary St 1, Astana", lat: 51.16, lng: 71.42 },
  });
  rid = (await restaurant.json()).id;
  for (const role of ["RESTAURANT_OWNER", "CUSTOMER", "COURIER"]) {
    const email = `e2e-${run}-checkout-${role.toLowerCase()}@test.damdi.kz`;
    const res = await api.post("/api/admin/users", {
      headers: bearer(token.admin),
      data: {
        email, password: PASSWORD, fullName: `E2E ${role}`, role,
        ...(role === "RESTAURANT_OWNER" ? { restaurantId: rid } : {}),
        ...(role === "COURIER" ? { vehicle: "bike" } : {}),
      },
    });
    expect(res.status()).toBe(201);
    people.push({ id: (await res.json()).id, email, role });
    token[role] = await login(api, email);
  }
  categoryId = (await (await api.post(`/api/restaurants/${rid}/categories`,
    { headers: bearer(token.RESTAURANT_OWNER), data: { name: "Soups", position: 1 } })).json()).id;
  soup = (await (await api.post(`/api/restaurants/${rid}/items`, {
    headers: bearer(token.RESTAURANT_OWNER), data: { categoryId, name: "Lentil soup", priceMinor: 150000 },
  })).json()).id;
});

test.afterAll(async () => {
  await api.patch("/api/couriers/me/availability", { headers: bearer(token.COURIER), data: { available: false } });
  if (rid) await api.patch(`/api/restaurants/${rid}/active`, { headers: bearer(token.admin), data: { active: false } });
  for (const p of people) await api.patch(`/api/admin/users/${p.id}`, { headers: bearer(token.admin), data: { enabled: false } });
  await api.dispose();
});

const email = (role: string) => people.find((p) => p.role === role)!.email;
const tenge = (n: string) => new RegExp(`${n.replace(" ", "\\s")}\\s₸`);   // money() uses a narrow space
const setSoupPrice = (priceMinor: number) => api.put(`/api/restaurants/${rid}/items/${soup}`,
  { headers: bearer(token.RESTAURANT_OWNER), data: { categoryId, name: "Lentil soup", priceMinor } });

/**
 * Soup in the cart, pin on NEAR, the required fields filled in. Each test types its own street:
 * the form starts with the customer's last address, and typing the same text again changes nothing.
 */
async function cartWithSoup(page: Page, street: string) {
  await page.goto(`/restaurants/${rid}`);
  await page.getByRole("button", { name: "Add Lentil soup" }).click();
  await page.goto("/cart");
  await page.getByRole("button", { name: "Use my location" }).click();
  await expect(page.getByRole("button", { name: "Use my location" })).toBeEnabled();   // pin moved: type after it
  await page.getByLabel("Street").fill(street);
  await page.getByLabel("Building").fill("7");
  await page.getByLabel("Phone").fill("+7 701 555 00 11");
}

test("structured address, card payment, the server's total confirmed in a sheet", async ({ browser }) => {
  const page = await signIn(browser, email("CUSTOMER"), { geolocation: NEAR });
  await cartWithSoup(page, "E2E street");
  await page.getByLabel("Apartment").fill("12");
  await page.getByLabel("Entrance").fill("2");
  await page.getByLabel("Floor").fill("4");
  await page.getByLabel("Intercom").fill("12K");
  await page.getByLabel("Note for the courier (optional)").fill(`e2e ${run}`);
  await page.getByRole("radio", { name: /Card \(demo\)/ }).check();

  // the fee and total come from POST /api/orders/quote (500 ₸ flat fee)
  await expect(page.getByText(tenge("2 000")).first()).toBeVisible();
  await page.getByRole("button", { name: "Continue" }).click();

  const sheet = page.getByRole("dialog", { name: "Confirm your order" });
  await expect(sheet).toContainText("E2E street 7");
  await expect(sheet).toContainText("apt 12 · entrance 2 · floor 4 · intercom 12K");
  await expect(sheet).toContainText("+7 701 555 00 11");
  await expect(sheet).toContainText("Card (demo)");
  await sheet.getByRole("button", { name: /^Confirm order · / }).click();

  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Paid by card (demo)")).toBeVisible();
  await expect(page.getByText("apt 12 · entrance 2 · floor 4 · intercom 12K")).toBeVisible();

  await page.getByRole("button", { name: "Cancel order" }).click();
  await expect(page.getByText("Refunded to card (demo)")).toBeVisible();
});

test("cart reprices itself and retrying after a lost response recovers the same order", async ({ browser }) => {
  const page = await signIn(browser, email("CUSTOMER"), { geolocation: NEAR });
  await cartWithSoup(page, "E2E retry street");
  expect((await setSoupPrice(165000)).status()).toBe(200);
  await expect(page.getByText("Price updated from")).toContainText(tenge("1 650"), { timeout: 25_000 });
  await page.getByRole("button", { name: "Continue" }).click();
  const confirm = page.getByRole("button", { name: /^Confirm order · / });
  await expect(confirm).toHaveText(tenge("2 150"));
  let submitted = "";
  await page.route("**/api/orders", async route => {
    if (route.request().method() !== "POST" || submitted) return route.continue();
    const response = await route.fetch();
    submitted = (await response.json()).id;
    await route.abort("connectionreset");
  });
  await confirm.click();
  await expect.poll(() => submitted).toBeTruthy();
  await confirm.click();
  await expect(page).toHaveURL(new RegExp("/orders/" + submitted + "$"));
  await page.getByRole("button", { name: "Cancel order" }).click();
});

test("a price change between Continue and Confirm is caught and the new total shown", async ({ browser }) => {
  const page = await signIn(browser, email("CUSTOMER"), { geolocation: NEAR });
  await setSoupPrice(150000);
  await cartWithSoup(page, "E2E second street");
  await page.getByRole("button", { name: "Continue" }).click();
  const sheet = page.getByRole("dialog", { name: "Confirm your order" });
  await expect(sheet.getByRole("button", { name: /^Confirm order · / })).toHaveText(tenge("2 000"));

  expect((await setSoupPrice(160000)).status()).toBe(200);      // the owner changes the price meanwhile
  await sheet.getByRole("button", { name: /^Confirm order · / }).click();
  await expect(sheet).toContainText("The total has changed");
  await expect(sheet.getByRole("button", { name: /^Confirm order · / })).toHaveText(tenge("2 100"));

  await sheet.getByRole("button", { name: /^Confirm order · / }).click();     // now with the new total
  await page.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
  await expect(page.getByText("Cash on delivery")).toBeVisible();
  await page.getByRole("button", { name: "Cancel order" }).click();
});

test("phone and apartment only for the courier who took the order; cash to collect", async ({ browser }) => {
  await setSoupPrice(150000);                                    // the test above raised it
  const created = await api.post("/api/orders", {
    headers: bearer(token.CUSTOMER),
    data: {
      restaurantId: rid, items: [{ menuItemId: soup, quantity: 1 }], dropoffLat: NEAR.latitude, dropoffLng: NEAR.longitude,
      address: { street: "E2E street", building: "9", apartment: "33", floor: "5" },
      contactPhone: "+77015550022", paymentMethod: "CASH",
    },
  });
  expect(created.status()).toBe(201);
  const order = await created.json();
  expect(order.dropoffAddress).toBe("E2E street 9");
  const forced = await api.post(`/api/admin/orders/${order.id}/force-status`,
    { headers: bearer(token.admin), data: { status: "ACCEPTED", reason: "e2e checkout: accepted" } });
  expect(forced.status()).toBe(200);

  try {
    // the restaurant and couriers who have not taken it see the one-line address only
    const owner = await (await api.get(`/api/orders/${order.id}`, { headers: bearer(token.RESTAURANT_OWNER) })).json();
    expect(owner.contactPhone).toBeNull();
    expect(owner.address).toBeNull();
    await api.patch("/api/couriers/me/availability", { headers: bearer(token.COURIER), data: { available: true } });
    const pool = await (await api.get("/api/orders/available", { headers: bearer(token.COURIER) })).json();
    const inPool = pool.find((o: { id: string }) => o.id === order.id);
    expect(inPool.dropoffAddress).toBe("E2E street 9");
    expect(inPool.contactPhone).toBeNull();

    expect((await api.post(`/api/deliveries/${order.id}/claim`, { headers: bearer(token.COURIER) })).status()).toBe(200);
    const page = await signIn(browser, email("COURIER"), { geolocation: NEAR });
    await page.goto("/courier");
    const card = page.getByRole("article", { name: `Order #${shortId(order.id)}` });
    await expect(card).toContainText("apt 33 · floor 5");
    await expect(card.getByRole("link", { name: "+77015550022" })).toHaveAttribute("href", "tel:+77015550022");
    await expect(card).toContainText(/Collect 2\s000\s₸ cash/);
  } finally {
    await api.post(`/api/admin/orders/${order.id}/force-status`,
      { headers: bearer(token.admin), data: { status: "CANCELLED", reason: "e2e checkout cleanup" } });
  }
});

test("an order in the old shape (one-line address only) still works", async () => {
  const res = await api.post("/api/orders", {
    headers: bearer(token.CUSTOMER),
    data: { restaurantId: rid, items: [{ menuItemId: soup, quantity: 1 }], dropoffAddress: "Old client 1",
      dropoffLat: NEAR.latitude, dropoffLng: NEAR.longitude },
  });
  expect(res.status()).toBe(201);
  const order = await res.json();
  expect(order).toMatchObject({ dropoffAddress: "Old client 1", address: null, paymentMethod: "CASH" });
  await api.post(`/api/orders/${order.id}/transitions`, { headers: bearer(token.CUSTOMER), data: { to: "CANCELLED", reason: "e2e checkout cleanup" } });
});

test("concurrent retries create one order and a changed request cannot reuse its key", async () => {
  const headers = { ...bearer(token.CUSTOMER), "Idempotency-Key": randomUUID() };
  const data = { restaurantId: rid, items: [{ menuItemId: soup, quantity: 1 }],
    dropoffAddress: "Retry 7", dropoffLat: NEAR.latitude, dropoffLng: NEAR.longitude };
  const results = await Promise.all([1, 2].map(() => api.post("/api/orders", { headers, data })));
  expect(results.map(response => response.status())).toEqual([201, 201]);
  const [first, second] = await Promise.all(results.map(response => response.json()));
  expect(second.id).toBe(first.id);
  expect((await api.post("/api/orders", { headers, data: { ...data, comment: "changed" } })).status()).toBe(409);
  await api.post(`/api/orders/${first.id}/transitions`, { headers, data: { to: "CANCELLED", reason: "Test complete" } });
});

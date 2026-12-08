import { expect, test, type APIRequestContext } from "@playwright/test";
import { bearer, login, PLOV, TANDYR } from "./helpers";

/**
 * Tenant isolation through the real gateway, with the real seed data: every role exists twice
 * (A and B), and B must not reach A's things. Rule of thumb:
 *   403 = "your role/tenant may not use this endpoint" (e.g. another restaurant's queue),
 *   404 = "that order/delivery does not exist for you" (we do not reveal it exists).
 * Setup: customer A orders at Tandyr & Co (restaurant A), staff A cooks it, courier A claims it.
 * The order is cancelled by the admin at the end, so the kitchen screen stays clean.
 */
const A = { customer: "customer@damdi.kz", staff: "staff@damdi.kz", owner: "owner@damdi.kz", courier: "courier@damdi.kz" };
const B = { customer: "customer2@damdi.kz", staff: "staff2@damdi.kz", owner: "owner2@damdi.kz", courier: "courier2@damdi.kz" };

test.describe.configure({ mode: "serial" });

let api: APIRequestContext;
const token: Record<string, string> = {};
let orderId = "";
let menuItemId = "";

test.beforeAll(async ({ playwright, baseURL }) => {
  api = await playwright.request.newContext({ baseURL, ignoreHTTPSErrors: true });
  for (const email of [...Object.values(A), ...Object.values(B), "admin@damdi.kz"]) {
    token[email] = await login(api, email);   // once per user: the gateway rate-limits logins
  }
  const menu = await (await api.get(`/api/restaurants/${TANDYR}/menu`)).json();
  menuItemId = menu.categories.flatMap((c: { items: { id: string; available: boolean }[] }) => c.items)
    .find((i: { available: boolean }) => i.available).id;

  const created = await api.post("/api/orders", {
    headers: bearer(token[A.customer]),
    data: { restaurantId: TANDYR, items: [{ menuItemId, quantity: 1 }], dropoffAddress: "authz test",
            dropoffLat: 51.15, dropoffLng: 71.43 },
  });
  expect(created.status()).toBe(201);
  orderId = (await created.json()).id;
  for (const to of ["ACCEPTED", "PREPARING", "READY"]) {
    expect((await api.post(`/api/orders/${orderId}/transitions`, { headers: bearer(token[A.staff]), data: { to } })).status()).toBe(200);
  }
  expect((await api.patch("/api/couriers/me/availability", { headers: bearer(token[A.courier]), data: { available: true } })).status()).toBe(200);
  expect((await api.post(`/api/deliveries/${orderId}/claim`, { headers: bearer(token[A.courier]) })).status()).toBe(200);
});

test.afterAll(async () => {
  if (orderId) {
    await api.post(`/api/admin/orders/${orderId}/force-status`, {
      headers: bearer(token["admin@damdi.kz"]), data: { status: "CANCELLED", reason: "e2e authz test cleanup" },
    });
  }
  await api.dispose();
});

/** status of METHOD path called as `who` (or anonymously) */
async function call(who: string | null, method: "GET" | "POST" | "PUT", path: string, data?: unknown) {
  const res = await api.fetch(path, { method, data, headers: who ? bearer(token[who]) : {} });
  return res.status();
}

test("A sees their own order (sanity check for the cases below)", async () => {
  for (const who of [A.customer, A.staff, A.owner, A.courier, "admin@damdi.kz"]) {
    expect(await call(who, "GET", `/api/orders/${orderId}`), who).toBe(200);
  }
  for (const who of [A.customer, A.staff, A.courier]) {
    expect(await call(who, "GET", `/api/deliveries/${orderId}/tracking`), who).toBe(200);
  }
});

test("without a token: 401; customer on admin endpoints: 403", async () => {
  expect(await call(null, "GET", "/api/orders/my")).toBe(401);
  expect(await call(null, "GET", `/api/orders/${orderId}`)).toBe(401);
  expect(await call(A.customer, "GET", "/api/admin/orders")).toBe(403);
  expect(await call(A.customer, "GET", "/api/admin/users")).toBe(403);
  expect(await call(A.customer, "GET", "/api/analytics/platform")).toBe(403);
  expect(await call(A.courier, "GET", "/api/couriers")).toBe(403);
});

test("customer B cannot read, track or cancel customer A's order (404)", async () => {
  expect(await call(B.customer, "GET", `/api/orders/${orderId}`)).toBe(404);
  expect(await call(B.customer, "GET", `/api/deliveries/${orderId}/tracking`)).toBe(404);
  expect(await call(B.customer, "GET", `/api/deliveries/${orderId}/photos`)).toBe(404);
  expect(await call(B.customer, "POST", `/api/orders/${orderId}/transitions`, { to: "CANCELLED" })).toBe(404);
  const mine = await (await api.get("/api/orders/my", { headers: bearer(token[B.customer]) })).json();
  expect(mine.map((o: { id: string }) => o.id)).not.toContain(orderId);
});

test("staff of restaurant B cannot see restaurant A's orders", async () => {
  expect(await call(B.staff, "GET", `/api/orders/${orderId}`)).toBe(404);
  expect(await call(B.staff, "GET", `/api/orders/restaurant/${TANDYR}?active=true`)).toBe(403);
  expect(await call(B.staff, "POST", `/api/orders/${orderId}/transitions`, { to: "CANCELLED", reason: "x" })).toBe(404);
  expect(await call(B.staff, "GET", `/api/deliveries/${orderId}/tracking`)).toBe(404);
  expect(await call(B.staff, "GET", `/api/orders/restaurant/${PLOV}?active=true`)).toBe(200);   // own queue works
});

test("owner of restaurant B cannot see A's analytics or change A's restaurant and menu (403)", async () => {
  expect(await call(B.owner, "GET", `/api/analytics/restaurants/${TANDYR}`)).toBe(403);
  expect(await call(B.owner, "GET", `/api/orders/${orderId}`)).toBe(404);
  expect(await call(B.owner, "PUT", `/api/restaurants/${TANDYR}`,
    { name: "Hacked", cuisine: "x", address: "x", lat: 51.1, lng: 71.4 })).toBe(403);
  const menu = await (await api.get(`/api/restaurants/${TANDYR}/menu`)).json();
  const categoryId = menu.categories[0].id;
  expect(await call(B.owner, "PUT", `/api/restaurants/${TANDYR}/items/${menuItemId}`,
    { categoryId, name: "Hacked", priceMinor: 1 })).toBe(403);
  expect(await call(B.owner, "GET", `/api/analytics/restaurants/${PLOV}`)).toBe(200);         // own works
});

test("courier B cannot see or work on courier A's delivery", async () => {
  expect(await call(B.courier, "GET", `/api/orders/${orderId}`)).toBe(404);
  expect(await call(B.courier, "GET", `/api/deliveries/${orderId}/tracking`)).toBe(404);
  expect(await call(B.courier, "GET", `/api/deliveries/${orderId}/photos`)).toBe(404);
  expect(await call(B.courier, "POST", `/api/orders/${orderId}/transitions`, { to: "PICKED_UP" })).toBe(404);
  expect(await call(B.courier, "POST", `/api/deliveries/${orderId}/photos/upload-url`, { contentType: "image/jpeg" })).toBe(403);
  expect(await call(B.courier, "POST", `/api/deliveries/${orderId}/claim`)).toBe(409);         // already taken
  const theirs = await (await api.get("/api/orders/courier?active=false", { headers: bearer(token[B.courier]) })).json();
  expect(theirs.map((o: { id: string }) => o.id)).not.toContain(orderId);
});

test("/internal and /actuator are not reachable through the gateway", async () => {
  expect(await call(A.customer, "GET", `/internal/orders/${orderId}`)).toBe(404);
  expect(await call(null, "GET", "/actuator/health")).toBe(404);
});

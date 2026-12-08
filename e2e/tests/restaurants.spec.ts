import { expect, test, type APIRequestContext } from "@playwright/test";
import { bearer, login, PASSWORD, PLOV, signIn } from "./helpers";

/**
 * Phase 2: restaurant management. Everything happens in a throwaway restaurant with its own
 * owner and staff, created here through the admin API, so the demo restaurants (which the other
 * tests order from) are never paused or changed. At the end the restaurant is deactivated, its
 * people blocked and the test orders cancelled.
 */
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36);
let api: APIRequestContext;
const token: Record<string, string> = {};
const people: Record<string, { id: string; email: string }> = {};
const orders: string[] = [];
let rid = "";
let soup = "";        // a dish whose price the owner changes
let bread = "";       // a dish staff put on the stop list

test.beforeAll(async ({ playwright, baseURL }) => {
  api = await playwright.request.newContext({ baseURL, ignoreHTTPSErrors: true });
  token.admin = await login(api, "admin@damdi.kz");
  token.customer = await login(api, "customer@damdi.kz");
  token.otherOwner = await login(api, "owner2@damdi.kz");

  const restaurant = await api.post("/api/restaurants", {
    headers: bearer(token.admin),
    data: { name: `E2E Kitchen ${run}`, cuisine: "Test", address: "Kenesary St 1, Astana", lat: 51.16, lng: 71.42, phone: "+77170000000" },
  });
  expect(restaurant.status()).toBe(201);
  rid = (await restaurant.json()).id;

  for (const role of ["RESTAURANT_OWNER", "RESTAURANT_STAFF"]) {
    const email = `e2e-${run}-${role.toLowerCase()}@test.damdi.kz`;
    const res = await api.post("/api/admin/users", {
      headers: bearer(token.admin), data: { email, password: PASSWORD, fullName: `E2E ${role}`, role, restaurantId: rid },
    });
    expect(res.status()).toBe(201);
    people[role] = { id: (await res.json()).id, email };
    token[role] = await login(api, email);
  }

  const owner = bearer(token.RESTAURANT_OWNER);
  const category = await (await api.post(`/api/restaurants/${rid}/categories`, { headers: owner, data: { name: "Soups", position: 1 } })).json();
  soup = (await (await api.post(`/api/restaurants/${rid}/items`,
    { headers: owner, data: { categoryId: category.id, name: "Lentil soup", priceMinor: 150000 } })).json()).id;
  bread = (await (await api.post(`/api/restaurants/${rid}/items`,
    { headers: owner, data: { categoryId: category.id, name: "Tandyr bread", priceMinor: 30000 } })).json()).id;
});

test.afterAll(async () => {
  for (const id of orders) {
    await api.post(`/api/admin/orders/${id}/force-status`,
      { headers: bearer(token.admin), data: { status: "CANCELLED", reason: "e2e restaurants test cleanup" } });
  }
  if (rid) await api.patch(`/api/restaurants/${rid}/active`, { headers: bearer(token.admin), data: { active: false } });
  for (const p of Object.values(people)) {
    await api.patch(`/api/admin/users/${p.id}`, { headers: bearer(token.admin), data: { enabled: false } });
  }
  await api.dispose();
});

/** Places an order for one dish as the demo customer; returns the response. */
async function order(menuItemId: string) {
  const res = await api.post("/api/orders", {
    headers: bearer(token.customer),
    data: { restaurantId: rid, items: [{ menuItemId, quantity: 1 }], dropoffAddress: "e2e restaurants", dropoffLat: 51.15, dropoffLng: 71.43 },
  });
  if (res.status() === 201) orders.push((await res.json()).id);
  return res;
}

test("a placed order keeps its price when the owner changes it later", async () => {
  const first = await order(soup);
  expect(first.status()).toBe(201);
  const placed = await first.json();
  expect(placed.itemsTotalMinor).toBe(150000);

  const res = await api.put(`/api/restaurants/${rid}/items/${soup}`, {
    headers: bearer(token.RESTAURANT_OWNER),
    data: { categoryId: await categoryOf(soup), name: "Lentil soup", priceMinor: 180000 },
  });
  expect(res.status()).toBe(200);

  const again = await (await api.get(`/api/orders/${placed.id}`, { headers: bearer(token.customer) })).json();
  expect(again.itemsTotalMinor).toBe(150000);                                // the old order: unchanged
  expect(again.items[0].unitPriceMinor).toBe(150000);
  expect((await (await order(soup)).json()).itemsTotalMinor).toBe(180000);  // a new order: the new price

  const audit = await (await api.get(`/api/admin/restaurant-audit?targetId=${soup}&action=ITEM_UPDATED`,
    { headers: bearer(token.admin) })).json();
  expect(audit.content[0].details).toMatchObject({ priceFrom: 150000, priceTo: 180000 });
  expect(audit.content[0].actorId).toBe(people.RESTAURANT_OWNER.id);
});

async function categoryOf(itemId: string): Promise<string> {
  const menu = await (await api.get(`/api/restaurants/${rid}/menu`)).json();
  return menu.categories.find((c: { items: { id: string }[] }) => c.items.some((i) => i.id === itemId)).id;
}

test("owner edits the menu and staff use the stop list; the customer sees both", async ({ browser }) => {
  const owner = await signIn(browser, people.RESTAURANT_OWNER.email);
  await owner.getByRole("link", { name: "Menu" }).click();
  await owner.getByRole("button", { name: "Edit Lentil soup" }).click();
  await owner.getByLabel("Price (₸)").fill("2000");
  await owner.getByRole("button", { name: "Save" }).click();
  await expect(owner.getByRole("listitem", { name: "Lentil soup" })).toContainText("2 000 ₸");

  const staff = await signIn(browser, people.RESTAURANT_STAFF.email);
  await staff.getByRole("link", { name: "Stop list" }).click();
  // click + wait: the box is controlled by the cached menu, which updates a moment after the click
  await staff.getByLabel("Tandyr bread sold out").click();
  await expect(staff.getByLabel("Tandyr bread sold out")).toBeChecked();
  await expect(staff.getByText("1 sold out right now.")).toBeVisible();

  const customer = await signIn(browser, "customer@damdi.kz");
  await customer.goto(`/restaurants/${rid}`);
  await expect(customer.getByText("2 000 ₸")).toBeVisible();
  await expect(customer.getByRole("button", { name: "Add Tandyr bread" })).toHaveCount(0);
  await expect(customer.getByText("Sold out")).toBeVisible();
  expect((await order(bread)).status()).toBe(409);                        // the API says the same

  await staff.getByLabel("Tandyr bread sold out").click();
  await expect(staff.getByLabel("Tandyr bread sold out")).not.toBeChecked();
  await expect(staff.getByText("Everything is available.")).toBeVisible();
});

test("the owner's pause closes ordering at once, in the app and in the API", async ({ browser }) => {
  const owner = await signIn(browser, people.RESTAURANT_OWNER.email);
  await owner.getByRole("link", { name: "Restaurant" }).click();
  await owner.getByRole("button", { name: "Pause orders" }).click();
  await expect(owner.getByRole("button", { name: "Resume taking orders" })).toBeVisible();

  const customer = await signIn(browser, "customer@damdi.kz");
  await customer.goto(`/restaurants/${rid}`);
  await expect(customer.getByRole("status")).toContainText("Not taking orders right now");
  await expect(customer.getByRole("button", { name: /^Add / })).toHaveCount(0);
  const refused = await order(soup);
  expect(refused.status()).toBe(400);
  expect((await refused.json()).detail).toContain("not taking orders right now");

  await owner.getByRole("button", { name: "Resume taking orders" }).click();
  await expect(owner.getByRole("button", { name: "Pause orders" })).toBeVisible();
  expect((await order(soup)).status()).toBe(201);
});

test("outside the opening hours the order is refused with the next opening time", async () => {
  // open only tomorrow (in the city's time zone), so it is closed now whatever the time of day
  const today = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone: "Asia/Almaty" }).format(new Date());
  const tomorrow = (["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(today) + 1) % 7 + 1;
  const owner = bearer(token.RESTAURANT_OWNER);
  const set = await api.put(`/api/restaurants/${rid}/opening-hours`,
    { headers: owner, data: { days: [{ day: tomorrow, opens: "10:00", closes: "22:00" }] } });
  expect(set.status()).toBe(200);
  expect((await set.json()).openNow).toBe(false);

  const refused = await order(soup);
  expect(refused.status()).toBe(400);
  expect((await refused.json()).detail).toMatch(/is closed now\. It opens on \w+day at 10:00\./);

  await api.put(`/api/restaurants/${rid}/opening-hours`, { headers: owner, data: { days: [] } });   // always open again
  expect((await order(soup)).status()).toBe(201);
});

test("another restaurant's owner cannot pause it, change its hours or its menu (403)", async () => {
  const other = bearer(token.otherOwner);
  expect((await api.patch(`/api/restaurants/${rid}/accepting-orders`, { headers: other, data: { acceptingOrders: false } })).status()).toBe(403);
  expect((await api.put(`/api/restaurants/${rid}/opening-hours`, { headers: other, data: { days: [] } })).status()).toBe(403);
  expect((await api.patch(`/api/restaurants/${rid}/items/${soup}/availability`, { headers: other, data: { available: false } })).status()).toBe(403);
  expect((await api.patch(`/api/restaurants/${rid}/accepting-orders`, { headers: bearer(token.RESTAURANT_STAFF),
    data: { acceptingOrders: false } })).status()).toBe(403);                                     // staff: stop list only
  expect((await api.patch(`/api/restaurants/${PLOV}/accepting-orders`, { headers: other, data: { acceptingOrders: true } })).status()).toBe(200);
});

test("blocking an owner ends their session in restaurant-service too", async () => {
  const old = bearer(token.RESTAURANT_OWNER);
  expect((await api.patch(`/api/restaurants/${rid}/accepting-orders`, { headers: old, data: { acceptingOrders: true } })).status()).toBe(200);
  const block = await api.patch(`/api/admin/users/${people.RESTAURANT_OWNER.id}`,
    { headers: bearer(token.admin), data: { enabled: false } });
  expect(block.status()).toBe(200);
  expect((await api.patch(`/api/restaurants/${rid}/accepting-orders`, { headers: old, data: { acceptingOrders: false } })).status()).toBe(401);
  expect((await api.put(`/api/restaurants/${rid}/items/${soup}`, { headers: old,
    data: { categoryId: await categoryOf(soup), name: "Hacked", priceMinor: 1 } })).status()).toBe(401);
});

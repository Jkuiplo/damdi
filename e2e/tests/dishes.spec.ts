import { expect, test, type APIRequestContext } from "@playwright/test";
import { bearer, login, PASSWORD, signIn, TANDYR } from "./helpers";

/**
 * Dish details (square cards, bottom sheet with nutrition) and dish ratings. Ratings run on a
 * throwaway restaurant, owner and customer, so the demo ratings and other tests are untouched.
 */
test.describe.configure({ mode: "serial" });

const run = Date.now().toString(36);
let api: APIRequestContext;
const token: Record<string, string> = {};
const people: { id: string; email: string }[] = [];
const orders: string[] = [];
let rid = "";
let soup = "";
let customerEmail = "";

test.beforeAll(async ({ playwright, baseURL }) => {
  api = await playwright.request.newContext({ baseURL, ignoreHTTPSErrors: true });
  token.admin = await login(api, "admin@damdi.kz");
  token.otherCustomer = await login(api, "customer2@damdi.kz");
  const restaurant = await api.post("/api/restaurants", {
    headers: bearer(token.admin),
    data: { name: `E2E Dishes ${run}`, cuisine: "Test", address: "Kenesary St 1, Astana", lat: 51.16, lng: 71.42 },
  });
  rid = (await restaurant.json()).id;
  for (const role of ["RESTAURANT_OWNER", "CUSTOMER"]) {
    const email = `e2e-${run}-dishes-${role.toLowerCase()}@test.damdi.kz`;
    const res = await api.post("/api/admin/users", {
      headers: bearer(token.admin),
      data: { email, password: PASSWORD, fullName: `E2E ${role}`, role, ...(role === "CUSTOMER" ? {} : { restaurantId: rid }) },
    });
    expect(res.status()).toBe(201);
    people.push({ id: (await res.json()).id, email });
    token[role] = await login(api, email);
  }
  customerEmail = people[1].email;
  const category = await (await api.post(`/api/restaurants/${rid}/categories`,
    { headers: bearer(token.RESTAURANT_OWNER), data: { name: "Soups", position: 1 } })).json();
  soup = (await (await api.post(`/api/restaurants/${rid}/items`, {
    headers: bearer(token.RESTAURANT_OWNER), data: { categoryId: category.id, name: "Lentil soup", priceMinor: 150000 },
  })).json()).id;
});

test.afterAll(async () => {
  if (rid) await api.patch(`/api/restaurants/${rid}/active`, { headers: bearer(token.admin), data: { active: false } });
  for (const p of people) await api.patch(`/api/admin/users/${p.id}`, { headers: bearer(token.admin), data: { enabled: false } });
  await api.dispose();
});

/** An order for the soup by the throwaway customer, delivered by an admin override. */
async function deliveredOrder(): Promise<string> {
  const res = await api.post("/api/orders", {
    headers: bearer(token.CUSTOMER),
    data: { restaurantId: rid, items: [{ menuItemId: soup, quantity: 1 }], dropoffAddress: "e2e dishes", dropoffLat: 51.15, dropoffLng: 71.43 },
  });
  expect(res.status()).toBe(201);
  const id = (await res.json()).id;
  orders.push(id);
  const forced = await api.post(`/api/admin/orders/${id}/force-status`,
    { headers: bearer(token.admin), data: { status: "DELIVERED", reason: "e2e dishes: delivered" } });
  expect(forced.status()).toBe(200);
  return id;
}

const rate = (orderId: string, as: string, stars = 5) =>
  api.post(`/api/orders/${orderId}/ratings`, { headers: bearer(as), data: { ratings: [{ menuItemId: soup, stars }] } });

async function soupRating() {
  const menu = await (await api.get(`/api/restaurants/${rid}/menu`)).json();
  return menu.categories[0].items[0].rating;
}

test("a dish opens in a bottom sheet with nutrition; Add works there; Back closes it", async ({ browser }) => {
  const page = await signIn(browser, "customer2@damdi.kz");
  await page.goto(`/restaurants/${TANDYR}`);
  await expect(page.getByRole("article", { name: "Beef samsa" })).toBeVisible();
  await page.getByRole("button", { name: "About Beef samsa" }).click();
  const sheet = page.getByRole("dialog", { name: "Beef samsa" });
  await expect(sheet).toBeVisible();
  await expect(page).toHaveURL(/\?dish=33333333-0000-4000-8000-000000000101/);
  await expect(sheet.getByText("kcal")).toBeVisible();
  await expect(sheet.getByText("per portion (approximate)", { exact: false })).toBeVisible();
  await sheet.getByRole("button", { name: /Add to cart/ }).click();
  await expect(sheet.getByText("1 in cart")).toBeVisible();
  await page.goBack();
  await expect(sheet).toHaveCount(0);
  await expect(page.getByRole("link", { name: /1 item · View cart/ })).toBeVisible();
  // a dish link opened directly works too, and Escape closes it
  await page.goto(`/restaurants/${TANDYR}?dish=33333333-0000-4000-8000-000000000101`);
  await expect(sheet).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(sheet).toHaveCount(0);
});

test("the owner fills in nutrition and the customer sees it in the sheet", async ({ browser }) => {
  const owner = await signIn(browser, people[0].email);
  await owner.getByRole("link", { name: "Menu" }).click();
  await owner.getByRole("button", { name: "Edit Lentil soup" }).click();
  await owner.getByLabel("Weight (g)").fill("350");
  await owner.getByLabel("kcal").fill("310");
  await owner.getByLabel("Protein (g)").fill("17");
  await owner.getByRole("button", { name: "Save" }).click();
  await expect(owner.getByRole("dialog")).toHaveCount(0);

  const customer = await signIn(browser, customerEmail);
  await customer.goto(`/restaurants/${rid}?dish=${soup}`);
  const sheet = customer.getByRole("dialog", { name: "Lentil soup" });
  await expect(sheet.getByText("310", { exact: true })).toBeVisible();
  await expect(sheet.getByText("17 g")).toBeVisible();
  await expect(sheet.getByText("350 g")).toBeVisible();
  await expect(sheet.getByText("fat")).toHaveCount(0);   // not given = not shown
});

test("after delivery the customer is asked, rates with stars, and the dish shows New until 3 ratings", async ({ browser }) => {
  const first = await deliveredOrder();
  const page = await signIn(browser, customerEmail);

  // asked on the restaurant list; "Not now" hides it for this order
  await page.goto("/restaurants");
  const prompt = page.getByRole("article", { name: "How was the food?" });
  await expect(prompt).toContainText(`E2E Dishes ${run}`);
  await page.getByRole("button", { name: "Not now" }).click();
  await expect(prompt).toHaveCount(0);

  // My orders marks it; the order page asks too
  await page.getByRole("link", { name: "My orders" }).click();
  await expect(page.getByText("Rate the food")).toBeVisible();
  await page.goto(`/orders/${first}`);
  await page.getByRole("radiogroup", { name: "Rating for Lentil soup" }).getByLabel("4 stars").check({ force: true });
  await page.getByRole("button", { name: "Send rating" }).click();
  await expect(page.getByText("Thank you for rating!")).toBeVisible();
  expect(await soupRating()).toEqual({ count: 1, average: null });   // shown as "New"

  // final: once per dish per order
  expect((await rate(first, token.CUSTOMER)).status()).toBe(409);

  for (const stars of [5, 5]) expect((await rate(await deliveredOrder(), token.CUSTOMER, stars)).status()).toBe(200);
  expect(await soupRating()).toEqual({ count: 3, average: 4.67 });
  await page.goto(`/restaurants/${rid}`);
  await expect(page.getByRole("article", { name: "Lentil soup" })).toContainText("4.7(3)");
});

test("only the order's customer, only after delivery", async () => {
  const delivered = await deliveredOrder();
  expect((await rate(delivered, token.otherCustomer)).status()).toBe(404);
  expect((await api.get(`/api/orders/${delivered}/ratings`, { headers: bearer(token.otherCustomer) })).status()).toBe(404);
  expect((await rate(delivered, token.RESTAURANT_OWNER)).status()).toBe(403);

  const open = await api.post("/api/orders", {
    headers: bearer(token.CUSTOMER),
    data: { restaurantId: rid, items: [{ menuItemId: soup, quantity: 1 }], dropoffAddress: "e2e", dropoffLat: 51.15, dropoffLng: 71.43 },
  });
  const openId = (await open.json()).id;
  const refused = await rate(openId, token.CUSTOMER);
  expect(refused.status()).toBe(400);
  expect((await refused.json()).detail).toContain("once the order is delivered");
  await api.post(`/api/admin/orders/${openId}/force-status`,
    { headers: bearer(token.admin), data: { status: "CANCELLED", reason: "e2e dishes cleanup" } });
  expect((await api.post(`/api/orders/${delivered}/ratings`, { headers: bearer(token.CUSTOMER),
    data: { ratings: [{ menuItemId: soup, stars: 6 }] } })).status()).toBe(400);
});

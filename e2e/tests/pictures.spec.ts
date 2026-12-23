import { readFileSync } from "node:fs";
import { expect, test, type APIRequestContext } from "@playwright/test";
import { bearer, login, PASSWORD, signIn, TANDYR } from "./helpers";

/**
 * Phase 3: pictures. A throwaway restaurant with its own owner, so the demo pictures are never
 * replaced. Pictures live in a private bucket: the app only ever gets short-lived signed links.
 */
test.describe.configure({ mode: "serial" });

const PHOTO = readFileSync(new URL("../../deploy/compose/seed-images/fries.jpg", import.meta.url));
const run = Date.now().toString(36);
let api: APIRequestContext;
const token: Record<string, string> = {};
const people: { id: string; email: string }[] = [];
let rid = "";
let soup = "";

test.beforeAll(async ({ playwright, baseURL }) => {
  api = await playwright.request.newContext({ baseURL, ignoreHTTPSErrors: true });
  token.admin = await login(api, "admin@damdi.kz");
  token.otherOwner = await login(api, "owner2@damdi.kz");
  token.staff = await login(api, "staff@damdi.kz");

  const restaurant = await api.post("/api/restaurants", {
    headers: bearer(token.admin),
    data: { name: `E2E Pictures ${run}`, cuisine: "Test", address: "Kenesary St 1, Astana", lat: 51.16, lng: 71.42 },
  });
  expect(restaurant.status()).toBe(201);
  rid = (await restaurant.json()).id;
  const email = `e2e-${run}-pictures-owner@test.damdi.kz`;
  const owner = await api.post("/api/admin/users", {
    headers: bearer(token.admin), data: { email, password: PASSWORD, fullName: "E2E pictures owner", role: "RESTAURANT_OWNER", restaurantId: rid },
  });
  expect(owner.status()).toBe(201);
  people.push({ id: (await owner.json()).id, email });
  token.owner = await login(api, email);

  const category = await (await api.post(`/api/restaurants/${rid}/categories`,
    { headers: bearer(token.owner), data: { name: "Soups", position: 1 } })).json();
  soup = (await (await api.post(`/api/restaurants/${rid}/items`,
    { headers: bearer(token.owner), data: { categoryId: category.id, name: "Lentil soup", priceMinor: 150000 } })).json()).id;
});

test.afterAll(async () => {
  if (rid) await api.patch(`/api/restaurants/${rid}/active`, { headers: bearer(token.admin), data: { active: false } });
  for (const p of people) await api.patch(`/api/admin/users/${p.id}`, { headers: bearer(token.admin), data: { enabled: false } });
  await api.dispose();
});

/** Asks for an upload link for the soup's picture. */
function uploadLink(as: string, contentType: string, sizeBytes: number) {
  return api.post(`/api/restaurants/${rid}/images/upload-url`, {
    headers: bearer(as), data: { target: "MENU_ITEM", targetId: soup, contentType, sizeBytes },
  });
}

test("the demo restaurants show their pictures through signed links only", async ({ browser }) => {
  const page = await signIn(browser, "customer@damdi.kz");
  await page.goto("/restaurants");
  const img = page.getByRole("link", { name: "Tandyr & Co" }).locator("img");
  await expect(img).toHaveAttribute("src", /\/catalog-images\/seed\/tandyr\.jpg\?X-Amz-/);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);

  const src = (await img.getAttribute("src"))!;
  expect((await api.get(src)).status()).toBe(200);
  expect((await api.get(src.split("?")[0])).status()).toBe(403);   // the bucket is private
});

test("owner adds a dish picture in the browser, the customer sees it, Remove brings back the dish icon", async ({ browser }) => {
  const owner = await signIn(browser, people[0].email);
  await owner.getByRole("link", { name: "Menu" }).click();
  await owner.getByRole("button", { name: "Edit Lentil soup" }).click();
  await owner.getByLabel("Picture of Lentil soup").setInputFiles({ name: "soup.jpg", mimeType: "image/jpeg", buffer: PHOTO });
  await expect(owner.getByText("Picture saved.")).toBeVisible();
  await expect(owner.getByRole("button", { name: "Remove picture" })).toBeVisible();

  const customer = await signIn(browser, "customer@damdi.kz");
  await customer.goto(`/restaurants/${rid}`);
  const img = customer.locator(`img[src*="/catalog-images/images/${rid}/"]`);
  await expect(img).toHaveCount(1);
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth)).toBeGreaterThan(0);

  const audit = await (await api.get(`/api/admin/restaurant-audit?targetId=${soup}&action=IMAGE_CHANGED`,
    { headers: bearer(token.admin) })).json();
  expect(audit.content[0]).toMatchObject({ actorId: people[0].id, details: { name: "Lentil soup" } });

  await owner.getByRole("button", { name: "Remove picture" }).click();
  await expect(owner.getByRole("button", { name: "Add picture" })).toBeVisible();
  await customer.reload();
  await expect(customer.getByRole("heading", { name: "Lentil soup" })).toBeVisible();
  const dish = customer.getByRole("article", { name: "Lentil soup" });
  await expect(dish.locator("img")).toHaveCount(0);
  await expect(dish.locator(".bg-placeholder")).toHaveCount(0);   // no picture: the line is just text
});

test("a file that is not a picture is refused in the browser and by the server", async ({ browser }) => {
  const owner = await signIn(browser, people[0].email);
  await owner.getByRole("link", { name: "Restaurant" }).click();
  await owner.getByLabel(/^Picture of E2E Pictures/).setInputFiles({ name: "menu.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") });
  await expect(owner.getByText("Please choose a JPEG, PNG or WebP picture.")).toBeVisible();

  // past the browser: a text file sent as "image/jpeg" is stored, then refused on confirm
  const text = Buffer.from("<html><script>alert(1)</script></html>");
  const link = await (await uploadLink(token.owner, "image/jpeg", text.length)).json();
  expect((await api.fetch(link.uploadUrl, { method: "PUT", headers: link.headers, data: text })).status()).toBe(200);
  const confirm = await api.put(`/api/restaurants/${rid}/items/${soup}/image`, { headers: bearer(token.owner), data: { key: link.key } });
  expect(confirm.status()).toBe(400);
  expect((await confirm.json()).detail).toBe("This file is not a JPEG, PNG or WebP picture.");
});

test("limits: size, type, the signed size, and someone else's restaurant", async () => {
  expect((await uploadLink(token.owner, "image/jpeg", 6 * 1024 * 1024)).status()).toBe(400);
  expect((await uploadLink(token.owner, "image/svg+xml", 1000)).status()).toBe(400);
  expect((await uploadLink(token.otherOwner, "image/jpeg", 1000)).status()).toBe(403);
  expect((await uploadLink(token.staff, "image/jpeg", 1000)).status()).toBe(403);

  // the link is signed for an exact size: a bigger file is refused by storage itself
  const link = await (await uploadLink(token.owner, "image/jpeg", 1000)).json();
  expect((await api.fetch(link.uploadUrl, { method: "PUT", headers: link.headers, data: PHOTO })).status()).toBe(403);

  // a key issued for this restaurant cannot be used by another owner, nor for another restaurant
  const ok = await (await uploadLink(token.owner, "image/jpeg", PHOTO.length)).json();
  await api.fetch(ok.uploadUrl, { method: "PUT", headers: ok.headers, data: PHOTO });
  expect((await api.put(`/api/restaurants/${TANDYR}/image`, { headers: bearer(token.admin), data: { key: ok.key } })).status()).toBe(400);
  expect((await api.put(`/api/restaurants/${rid}/items/${soup}/image`, { headers: bearer(token.otherOwner), data: { key: ok.key } })).status()).toBe(403);
});

test("if a picture cannot be loaded, the letter placeholder is shown instead of a broken image", async ({ browser }) => {
  const page = await signIn(browser, "customer@damdi.kz");
  await page.route("**/catalog-images/**", (route) => route.fulfill({ status: 503 }));
  await page.goto("/restaurants");
  const card = page.getByRole("link", { name: "Tandyr & Co" });
  await expect(card).toBeVisible();
  await expect(card.locator("img")).toHaveCount(0);
  await expect(card.getByText("TC", { exact: true })).toBeVisible();
});

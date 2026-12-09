import { expect, test, type APIRequestContext, type Page } from "@playwright/test";
import { bearer, login, shortId, signIn, TANDYR } from "./helpers";

/**
 * Staff dashboard and the new-order alert: today's tiles, sound on (remembered), a new order
 * chimes, shows a banner and a NEW badge and flashes the title, also on another staff page.
 * Real sound cannot be heard by a test: playChime() counts on <html data-chimes>.
 */
test("new order alert and today's numbers", async ({ browser, request }) => {
  const customer = await login(request, "customer@damdi.kz");
  const staffToken = await login(request, "staff@damdi.kz");
  const staff = await signIn(browser, "staff@damdi.kz");
  let orderId: string | null = null;

  try {
    await staff.goto("/kitchen");
    const ordersToday = tile(staff, "Orders today");
    await expect(ordersToday).toHaveText(/^\d+$/);
    const before = Number(await ordersToday.textContent());

    // sound on: plays a sample chime (we are in a click) and is remembered
    const sound = staff.getByRole("button", { name: /^Sound (on|off)$/ });
    if ((await sound.getAttribute("aria-pressed")) !== "true") await sound.click();
    await expect(sound).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => chimes(staff)).toBeGreaterThanOrEqual(1);
    const chimesBefore = await chimes(staff);

    // a new order arrives (placed by the customer through the API)
    orderId = await placeOrder(request, customer);
    const card = staff.getByRole("article", { name: `Order #${shortId(orderId)}` });
    await expect(card).toContainText("NEW");
    await expect(staff.getByRole("alert").filter({ hasText: /new orders? waiting/ })).toBeVisible();
    await expect.poll(() => chimes(staff)).toBeGreaterThan(chimesBefore);
    await expect.poll(() => staff.title(), { timeout: 5_000 }).toMatch(/New order/);
    await expect(ordersToday).toHaveText(String(before + 1));

    // the alert follows to the other staff pages; the Today page has the hourly chart
    await staff.getByRole("link", { name: "Today" }).click();
    await expect(staff.getByRole("heading", { name: "Orders by hour" })).toBeVisible();
    await expect(staff.getByRole("link", { name: "Open the queue" })).toBeVisible();

    // after a reload the choice is still "on"
    await staff.reload();
    await expect(staff.getByRole("button", { name: "Sound on" })).toHaveAttribute("aria-pressed", "true");

    // accepted: no longer new, the banner goes away (if nothing else waits)
    expect((await request.post(`/api/orders/${orderId}/transitions`,
      { headers: bearer(staffToken), data: { to: "ACCEPTED" } })).status()).toBe(200);
    await staff.goto("/kitchen");
    await expect(card).not.toContainText("NEW");
  } finally {
    if (orderId) {
      await request.post(`/api/orders/${orderId}/transitions`,
        { headers: bearer(staffToken), data: { to: "CANCELLED", reason: "e2e clean up" } });
    }
    await staff.getByRole("button", { name: "Sound on" }).click().catch(() => {});   // leave it off
  }
});

/** The big number of a KPI tile. */
const tile = (page: Page, label: string) =>
  page.getByText(label, { exact: true }).locator("xpath=..").locator("p").nth(1);

const chimes = (page: Page) => page.evaluate(() => Number(document.documentElement.dataset.chimes ?? 0));

async function placeOrder(request: APIRequestContext, customer: string): Promise<string> {
  const menu = await (await request.get(`/api/restaurants/${TANDYR}/menu`)).json();
  const item = menu.categories.flatMap((c: { items: { id: string; available: boolean }[] }) => c.items)
    .find((i: { available: boolean }) => i.available);
  const res = await request.post("/api/orders", {
    headers: bearer(customer),
    data: { restaurantId: TANDYR, items: [{ menuItemId: item.id, quantity: 1 }],
      dropoffAddress: "E2E kitchen, Turan 5", dropoffLat: 51.122, dropoffLng: 71.44 },
  });
  expect(res.status()).toBe(201);
  return (await res.json()).id;
}

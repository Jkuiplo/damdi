import { expect, test, type Browser, type Page } from "@playwright/test";
import { fakeJpeg, HOME, LOGIN_ATTEMPTS, LOGIN_RETRY_MS, PASSWORD, shortId, sleep, TANDYR } from "./helpers";

/**
 * The main flow in real browsers, one per person, all at the same time:
 * customer orders -> kitchen accepts, cooks, marks ready -> courier takes it, picks it up,
 * uploads the delivery photo -> the photo is verified -> the customer sees "Delivered".
 * Courier 3 (Yerlan) is used so the demo courier's state is not touched.
 */
test("customer orders, kitchen cooks, courier delivers", async ({ browser }) => {
  const run = Date.now().toString(36);               // makes this run's order easy to recognise
  const customer = await signIn(browser, "customer@damdi.kz", { geolocation: HOME });
  const staff = await signIn(browser, "staff@damdi.kz");
  const courier = await signIn(browser, "courier3@damdi.kz", { geolocation: { latitude: 51.1670, longitude: 71.4240 } });

  // --- customer: menu -> cart -> order
  await customer.goto(`/restaurants/${TANDYR}`);
  await customer.getByRole("button", { name: /^Add / }).first().click();
  await customer.goto("/cart");
  await customer.getByLabel("Street and building").fill(`E2E ${run}, Kenesary St 40`);
  await customer.getByLabel("Note for the courier (optional)").fill(`e2e ${run}`);
  await customer.getByRole("button", { name: "Use my location" }).click();
  await customer.getByRole("button", { name: "Place order" }).click();
  await customer.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
  const orderId = customer.url().split("/").pop()!;
  const card = (page: Page) => page.getByRole("article", { name: `Order #${shortId(orderId)}` });

  // --- kitchen: the new ticket appears by itself (polling); three steps
  await staff.goto("/kitchen");
  for (const step of ["Accept", "Start cooking", "Mark ready"]) {
    await card(staff).getByRole("button", { name: step }).click();
  }
  await expect(card(staff)).toContainText(/Waiting for a courier|Courier assigned/);

  // --- courier: online -> take -> picked up -> photo
  await courier.goto("/courier");
  const toggle = courier.getByRole("button", { name: /^Go (online|offline)$/ });
  await expect(toggle).toBeVisible();              // wait for the profile before reading its state
  if ((await toggle.textContent())?.includes("Go online")) {
    await toggle.click();
  }
  await expect(courier.getByRole("button", { name: "Go offline" })).toBeVisible();
  await card(courier).getByRole("button", { name: "Take order" }).click();
  await card(courier).getByRole("button", { name: "I picked up the order" }).click();
  await card(courier).locator('input[type="file"]')
    .setInputFiles({ name: "door.jpg", mimeType: "image/jpeg", buffer: fakeJpeg() });

  // --- the storage event runs the verifier; the customer's page updates by polling
  await expect(customer.getByText("Delivered. Enjoy your meal!")).toBeVisible({ timeout: 45_000 });

  // the kitchen ticket leaves the live queue once the order is delivered
  await expect(card(staff)).toHaveCount(0, { timeout: 20_000 });
  await courier.getByRole("button", { name: "Go offline" }).click();   // leave courier 3 as the seed has it
});

async function signIn(browser: Browser, email: string, opts: { geolocation?: { latitude: number; longitude: number } } = {}) {
  const context = await browser.newContext({
    geolocation: opts.geolocation,
    permissions: opts.geolocation ? ["geolocation"] : [],
  });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  for (let attempt = 1; ; attempt++) {   // same rate-limit handling as login() in helpers.ts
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

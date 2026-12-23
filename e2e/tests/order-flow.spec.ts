import { expect, test, type Page } from "@playwright/test";
import { HOME, shortId, signIn, TANDYR } from "./helpers";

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
  await customer.getByRole("button", { name: "Use my location" }).click();
  await expect(customer.getByRole("button", { name: "Use my location" })).toBeEnabled();   // pin moved: type after it
  await customer.getByLabel("Street").fill(`E2E ${run} Kenesary St`);
  await customer.getByLabel("Building").fill("40");
  await customer.getByLabel("Note for the courier (optional)").fill(`e2e ${run}`);
  await expect(customer.getByLabel("Phone")).toHaveValue("+77010000002");   // from the profile
  await customer.getByRole("button", { name: "Continue" }).click();
  await customer.getByRole("button", { name: /^Confirm order · / }).click();
  await customer.waitForURL(/\/orders\/[0-9a-f-]{36}$/);
  const orderId = customer.url().split("/").pop()!;
  const card = (page: Page) => page.getByRole("article", { name: `Order #${shortId(orderId)}` });

  // --- kitchen: the new ticket appears by itself (polling); three steps
  await staff.goto("/kitchen");
  await expect(card(staff).getByRole("link", { name: /Call customer/ })).toHaveAttribute("href", "tel:+77010000002");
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
    .setInputFiles({ name: "door.jpg", mimeType: "image/jpeg", buffer: await courier.screenshot({ type: "jpeg", quality: 90 }) });

  await expect(card(courier).getByText("Retake photo")).toBeVisible();
  await card(courier).getByRole("button", { name: "Send photo" }).click();

  // --- the storage event runs the verifier; the customer's page updates by polling
  await expect(customer.getByText("Delivered. Enjoy your meal!")).toBeVisible({ timeout: 45_000 });

  const admin = await signIn(browser, "admin@damdi.kz");
  await admin.goto("/admin/orders");
  await admin.getByRole("row", { name: `Order #${shortId(orderId)}` }).click();
  const proof = admin.getByRole("img", { name: "Delivery photo (verified)" });
  await expect(proof).toBeVisible();
  await expect.poll(() => proof.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await admin.context().close();

  await customer.getByRole("button", { name: "Order again" }).click();
  await expect(customer).toHaveURL(/\/cart$/);
  await customer.context().setOffline(true);
  await expect(customer.getByText(/Offline · waiting for connection/)).toBeVisible();
  await customer.context().setOffline(false);
  await expect(customer.getByText(/Offline · waiting for connection/)).toHaveCount(0);

  // the kitchen ticket leaves the live queue once the order is delivered
  await expect(card(staff)).toHaveCount(0, { timeout: 20_000 });
  await courier.getByRole("button", { name: "Go offline" }).click();   // leave courier 3 as the seed has it
});

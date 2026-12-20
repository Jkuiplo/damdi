import { expect, test, type APIRequestContext } from "@playwright/test";
import { bearer, login, shortId, signIn, TANDYR } from "./helpers";

/**
 * Courier assignment in the browser: an offer with a countdown -> decline -> the admin sees
 * "needs a courier" and assigns one -> the courier gives it back -> a new offer is accepted.
 * Uses courier 2 (Asel), standing at the restaurant. The other couriers go offline for the test
 * so the offer goes to her; courier 1 is put back online at the end, as the seed has him.
 */
test("offer, decline, admin assigns, give back, accept", async ({ browser, request }) => {
  const admin = await login(request, "admin@damdi.kz");
  const customerToken = await login(request, "customer@damdi.kz");
  const staffToken = await login(request, "staff@damdi.kz");
  const others = [await login(request, "courier@damdi.kz"), await login(request, "courier3@damdi.kz")];
  for (const t of others) await setOnline(request, t, false);

  const restaurant = await (await request.get(`/api/restaurants/${TANDYR}`)).json();
  const courier = await signIn(browser, "courier2@damdi.kz", { geolocation: { latitude: restaurant.lat, longitude: restaurant.lng } });
  const adminPage = await signIn(browser, "admin@damdi.kz");
  const orders: string[] = [];

  try {
    await courier.goto("/courier");
    const toggle = courier.getByRole("button", { name: /^Go (online|offline)$/ });
    await expect(toggle).toBeVisible();
    if ((await toggle.textContent())?.includes("Go online")) await toggle.click();
    await expect(courier.getByText("Online: sharing your location")).toBeVisible();   // position sent

    // --- an offer appears with a countdown; decline it
    const first = await readyOrder(request, customerToken, staffToken);
    orders.push(first);
    const offer = courier.getByRole("article", { name: "New order offer" });
    await expect(offer).toContainText("Tandyr & Co");
    await expect(offer).toContainText(/seconds/);
    await offer.getByRole("button", { name: "Decline" }).click();
    await expect(offer).toHaveCount(0);

    // --- nobody else is online: the admin sees the alert and gives the order to Asel
    await adminPage.goto("/admin/users");
    await expect(adminPage.getByLabel(/awaiting courier/).first()).toBeVisible();
    await adminPage.goto("/admin/orders");
    const alert = adminPage.getByRole("alert").filter({ hasText: "need" });
    await expect(alert).toContainText(shortId(first));
    await alert.getByRole("button", { name: new RegExp(shortId(first), "i") }).click();
    const drawer = adminPage.getByRole("dialog", { name: "Order details" });
    await expect(drawer).toContainText("Asel Courier");                // the declined offer
    await drawer.getByLabel("Give to a courier").selectOption({ label: "Asel Courier" });
    await drawer.getByLabel("Reason").first().fill("e2e: nobody accepted");
    await drawer.getByRole("button", { name: "Assign courier" }).click();
    await expect(drawer).toContainText(/Asel Courier since/);

    // --- Asel has it now, and gives it back
    const delivery = courier.getByRole("article", { name: `Order #${shortId(first)}` });
    await expect(delivery).toBeVisible();
    await delivery.getByRole("button", { name: "Can't deliver this order" }).click();
    await courier.getByLabel("Reason (optional)").fill("e2e: flat tyre");
    await courier.getByRole("button", { name: "Give it back" }).click();
    // no longer hers: it is back in "Available orders" (anyone may still take it from the list)
    await expect(delivery.getByRole("button", { name: "Take order" })).toBeVisible();
    await expect(courier.getByRole("button", { name: "Can't deliver this order" })).toHaveCount(0);

    // --- the next order: accept the offer, it becomes her delivery
    const second = await readyOrder(request, customerToken, staffToken);
    orders.push(second);
    await expect(offer).toBeVisible();
    await offer.getByRole("button", { name: "Accept" }).click();
    await expect(courier.getByRole("article", { name: `Order #${shortId(second)}` })).toBeVisible();
  } finally {
    for (const id of orders) {
      await request.post(`/api/admin/orders/${id}/force-status`,
        { headers: bearer(admin), data: { status: "CANCELLED", reason: "e2e clean up" } });
    }
    await courier.getByRole("button", { name: "Go offline" }).click().catch(() => {});
    await setOnline(request, others[0], true);                          // courier 1 is online in the seed
  }
});

async function setOnline(request: APIRequestContext, token: string, available: boolean) {
  const res = await request.patch("/api/couriers/me/availability", { headers: bearer(token), data: { available } });
  expect(res.status()).toBe(200);
}

/** Places a cash order at Tandyr & Co and moves it to READY (offers start at the latest there). */
async function readyOrder(request: APIRequestContext, customer: string, staff: string): Promise<string> {
  const menu = await (await request.get(`/api/restaurants/${TANDYR}/menu`)).json();
  const item = menu.categories.flatMap((c: { items: { id: string; available: boolean }[] }) => c.items)
    .find((i: { available: boolean }) => i.available);
  const res = await request.post("/api/orders", {
    headers: bearer(customer),
    data: { restaurantId: TANDYR, items: [{ menuItemId: item.id, quantity: 1 }],
      dropoffAddress: "E2E dispatch, Turan 5", dropoffLat: 51.122, dropoffLng: 71.44 },
  });
  expect(res.status()).toBe(201);
  const id = (await res.json()).id;
  for (const to of ["ACCEPTED", "PREPARING", "READY"]) {
    expect((await request.post(`/api/orders/${id}/transitions`, { headers: bearer(staff), data: { to } })).status()).toBe(200);
  }
  return id;
}

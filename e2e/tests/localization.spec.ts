import { test, expect, type Page } from "@playwright/test";
import { bearer, login, PASSWORD, postLogin, shortId, signIn, TANDYR } from "./helpers";

async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
}

test("owner, admin and customer share a localized menu with independent source fields", async ({ browser, request }, info) => {
  test.setTimeout(180_000);
  const headers = bearer(await login(request, "admin@damdi.kz"));
  const run = Date.now();
  const base = "/api/restaurants";
  const { id } = await (await request.post(base, { headers, data: {
    name: "Localization " + run, cuisine: "Test", address: "Kenesary 1", lat: 51.16, lng: 71.42,
  } })).json();
  const users = [];
  const pages: Page[] = [];
  try {
    for (const role of ["RESTAURANT_OWNER", "CUSTOMER"]) {
      const email = `lang-${run}-${role.toLowerCase()}@test.damdi.kz`;
      const created = await request.post("/api/admin/users", { headers, data: {
        email, role, password: PASSWORD, fullName: "Localization test",
        restaurantId: role === "CUSTOMER" ? undefined : id,
      } });
      expect(created.status()).toBe(201);
      users.push({ id: (await created.json()).id, email });
    }
    const url = `${base}/${id}/translations`;
    if (process.env.TRANSLATION_DEMO_FAIL === "true") {
      const owner = await signIn(browser, users[0].email);
      pages.push(owner);
      await owner.goto("/owner/restaurant");
      await owner.getByLabel("Name", { exact: true }).fill("Fresh broth");
      await owner.getByRole("button", { name: "Save details" }).click();
      await expect(owner.getByText("Saved.", { exact: true })).toBeVisible();
      await expect.poll(async () => {
        const result = await (await request.get(url, { headers })).json();
        return result.fields.find((f: { lang: string }) => f.lang === "en")?.status;
      }, { timeout: 140000 }).toBe("FAILED");
      await owner.getByRole("button", { name: "EN", exact: true }).click();
      await expect(owner.getByText("Translation failed")).toBeVisible();
      await expect(owner.getByRole("button", { name: "Retry" })).toBeVisible();
      await owner.context().close();
      const customer = await signIn(browser, users[1].email);
      pages.push(customer);
      await customer.goto(`/restaurants/${id}`);
      await expect(customer.getByRole("heading", { name: "Fresh broth", exact: true })).toBeVisible();
      await expect(customer.getByRole("alert")).toHaveCount(0);
      return;
    }
    const category = await (await request.post(`${base}/${id}/categories`, { headers, data: { name: "Soup", position: 1 } })).json();
    const dish = await (await request.post(`${base}/${id}/items`, { headers, data: {
      categoryId: category.id, name: "Broth", priceMinor: 100000,
    } })).json();
    const other = bearer(await login(request, "owner2@damdi.kz"));
    expect((await request.get(url, { headers: other })).status()).toBe(403);
    expect((await request.put(url, { headers: other, data: {
      entityType: "MENU_ITEM", entityId: dish.id, lang: "kk", field: "name", value: "X",
    } })).status()).toBe(403);

    let geometry;
    let owner: Page | undefined;
    for (const role of ["admin", "owner"]) {
      const page = await signIn(browser, role === "admin" ? "admin@damdi.kz" : users[0].email);
      pages.push(page);
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(role === "owner" ? "/owner/menu" : `/admin/restaurants/${id}?tab=menu`);
      await page.getByRole("button", { name: "Edit Broth" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog.getByRole("button", { name: "RU", exact: true })).toHaveAttribute("aria-pressed", "true");
      await expect(dialog.getByLabel("Name", { exact: true })).toHaveValue("Broth");
      await expect(dialog.getByLabel(/Price \(₸\)/)).toHaveValue("1000");
      await fits(page);
      const screenshot = await dialog.screenshot({ path: info.outputPath(role + ".png") });
      await info.attach(role, { body: screenshot, contentType: "image/png" });
      const boxes = await dialog.locator("input,textarea,select").evaluateAll(nodes =>
        nodes.map(n => [n.clientWidth, n.clientHeight]));
      if (geometry) expect(boxes).toEqual(geometry);
      geometry = boxes;
      if (role === "admin") await page.context().close();
      else owner = page;
    }
    if (!owner) throw new Error("Owner editor did not open");
    const dialog = owner.getByRole("dialog");
    await dialog.getByRole("button", { name: "KK", exact: true }).click();
    if (process.env.TRANSLATION_PROVIDER === "none") {
      await expect(dialog.getByText("No translation")).toHaveCount(2);
      await expect(dialog.getByText("Translate automatically")).toHaveCount(0);
    }
    await dialog.getByLabel("Name", { exact: true }).fill("Сорпа");
    await dialog.getByRole("button", { name: "Save", exact: true }).click();
    await expect(dialog).toHaveCount(0);
    await owner.context().close();
    const customer = await signIn(browser, users[1].email);
    pages.push(customer);
    await customer.setViewportSize({ width: 360, height: 800 });
    await customer.goto(`/restaurants/${id}`);
    await expect(customer.getByRole("article", { name: /Broth/ })).toBeVisible();
    await customer.getByRole("button", { name: "Language", exact: true }).click();
    await customer.getByRole("button", { name: "Қазақша" }).click();
    await expect(customer.locator("html")).toHaveAttribute("lang", "kk");
    await expect(customer.getByRole("article", { name: "Сорпа" })).toBeVisible();
    await fits(customer);
    await customer.getByRole("button", { name: "Сорпа туралы" }).click();
    await customer.getByRole("button", { name: /Себетке/ }).click();
    await fits(customer);
    await customer.goto("/cart");
    await expect(customer.getByText("Сорпа", { exact: true }).first()).toBeVisible();
    await fits(customer);
    const profile = await request.get("/api/auth/me", { headers: bearer(await login(request, users[1].email)) });
    expect((await profile.json()).language).toBe("kk");

  } finally {
    for (const page of pages) if (!page.isClosed()) await page.context().close();
    for (const user of users) await request.patch("/api/admin/users/" + user.id, { headers, data: { enabled: false } });
    await request.patch(`${base}/${id}/active`, { headers, data: { active: false } });
  }
});

test("phone layouts keep localized tracking and kitchen tickets in view", async ({ browser, request }) => {
  const auth = async (email: string) => {
    return (await postLogin(request, email, PASSWORD)).json();
  };
  const customer = await auth("customer@damdi.kz");
  const staff = await auth("staff@damdi.kz");
  const headers = bearer(customer.token);
  const menu = await (await request.get(`/api/restaurants/${TANDYR}/menu`)).json();
  const item = menu.categories.flatMap((c: {items: unknown[]}) => c.items).find((i: {available: boolean}) => i.available);
  const placed = await request.post("/api/orders", { headers, data: {
    restaurantId: TANDYR, items: [{ menuItemId: item.id, quantity: 1 }],
    dropoffAddress: "Test", dropoffLat: 51.15, dropoffLng: 71.43,
  } });
  expect(placed.status()).toBe(201);
  const order = await placed.json();
  try {
    for (const locale of ["ru", "kk"]) {
      const context = await browser.newContext({ locale, viewport: { width: 360, height: 800 } });
      try {
        for (const session of [customer, staff]) {
          const page = await context.newPage();
          await page.addInitScript(data => localStorage.setItem("damdi.auth", JSON.stringify(data)), session);
          await page.goto(session === customer ? "/orders/" + order.id : "/kitchen");
          await expect(page.locator("html")).toHaveAttribute("lang", locale);
          await expect(page.getByText(new RegExp(shortId(order.id), "i")).first()).toBeVisible();
          await expect(page.getByText(item.name, { exact: false }).first()).toBeVisible();
          await fits(page);
          await page.close();
        }
      } finally { await context.close(); }
    }
  } finally {
    await request.post("/api/admin/orders/" + order.id + "/force-status", {
      headers: bearer(await login(request, "admin@damdi.kz")), data: { status: "CANCELLED", reason: "e2e clean up" },
    });
  }
});

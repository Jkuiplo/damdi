import { expect, test } from "@playwright/test";
import { bearer, login, signIn } from "./helpers";

/**
 * "Contact us / Add your restaurant": a visitor (no login) sends the form from the landing page,
 * the admin finds it in Requests, creates the restaurant from it (prefilled), and the request is
 * marked "Restaurant created" with a link. The restaurant is deactivated at the end.
 */
test("partner request from the landing page to a new restaurant", async ({ browser, request }) => {
  const run = Date.now().toString(36);
  const restaurantName = `E2E Partner ${run}`;
  const admin = await login(request, "admin@damdi.kz");
  let restaurantId: string | null = null;

  try {
    // --- visitor
    const visitor = await (await browser.newContext()).newPage();
    await visitor.goto("/");
    await visitor.getByRole("button", { name: "Contact us / Add your restaurant" }).click();
    const sheet = visitor.getByRole("dialog", { name: "Add your restaurant" });
    await sheet.getByLabel("Your name").fill("Aigerim");
    await sheet.getByLabel("Restaurant name").fill(restaurantName);
    await sheet.getByLabel("Phone or email").fill("call me");
    await expect(sheet.getByText("a phone number or an email address")).toBeVisible();
    await expect(sheet.getByRole("button", { name: "Send" })).toBeDisabled();
    await sheet.getByLabel("Phone or email").fill("+7 701 555 0199");
    await sheet.getByLabel("Message (optional)").fill("Family bakery, e2e test");
    await sheet.getByRole("button", { name: "Send" }).click();
    await expect(sheet.getByText("Thanks, we'll get in touch.")).toBeVisible();

    // --- admin: inbox -> request -> create restaurant (prefilled)
    const page = await signIn(browser, "admin@damdi.kz");
    await page.getByRole("link", { name: /Requests/ }).click();
    await page.getByRole("article", { name: `Request from ${restaurantName}` }).getByRole("button").click();
    const drawer = page.getByRole("dialog", { name: "Partner request" });
    await expect(drawer).toContainText("Family bakery, e2e test");
    await expect(drawer.getByRole("link", { name: /\+7 701 555 0199/ })).toHaveAttribute("href", "tel:+77015550199");
    await drawer.getByRole("button", { name: "Mark contacted" }).click();
    await expect(drawer).toContainText("Contacted");
    await drawer.getByRole("button", { name: "Create restaurant" }).click();

    const form = page.getByRole("article", { name: "New restaurant" });
    await expect(form).toContainText("From the request of Aigerim");
    await expect(form.getByLabel("Name")).toHaveValue(restaurantName);
    await expect(form.getByLabel("Phone")).toHaveValue("+7 701 555 0199");
    await form.getByLabel("Cuisine").fill("Bakery");
    await form.getByRole("textbox", { name: "Address", exact: true }).fill("Kenesary 1");
    await form.getByRole("button", { name: "Create restaurant" }).click();
    await page.waitForURL(/\/admin\/restaurants\/[0-9a-f-]{36}$/);
    restaurantId = page.url().split("/").pop()!;

    // --- the request now says so and links to the restaurant
    await page.goto("/admin/requests?status=CREATED");
    await page.getByRole("article", { name: `Request from ${restaurantName}` }).getByRole("button").click();
    await expect(drawer).toContainText("Restaurant created");
    await expect(drawer.getByRole("link", { name: "Open the restaurant" })).toHaveAttribute("href", `/admin/restaurants/${restaurantId}`);
    await expect(drawer.getByRole("button", { name: "Create restaurant" })).toHaveCount(0);   // final
  } finally {
    if (restaurantId) {
      await request.patch(`/api/restaurants/${restaurantId}/active`, { headers: bearer(admin), data: { active: false } });
    }
  }
});

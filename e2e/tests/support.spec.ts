import { expect, test } from "@playwright/test";
import { bearer, login, signIn } from "./helpers";

/**
 * Support chat with the offline demo assistant: the customer asks about an order, then for a
 * person; the admin answers from Support; the customer sees it (and a "new reply" dot when the
 * chat is closed); the bot stays silent while an operator is on it. Handed back at the end.
 */
test("support chat: bot, hand-over, operator reply", async ({ browser, request }) => {
  const admin = await login(request, "admin@damdi.kz");
  const customerToken = await login(request, "customer@damdi.kz");
  const handBack = async () => {
    const mine = await (await request.get("/api/support/conversation", { headers: bearer(customerToken) })).json();
    if (mine.id) await request.post(`/api/admin/support/${mine.id}/hand-back`, { headers: bearer(admin) });
  };
  await handBack();                                 // one conversation per customer, kept between runs

  try {
    // --- customer: the bot answers, then hands over
    const customer = await signIn(browser, "customer@damdi.kz");
    await customer.getByRole("button", { name: /^Support chat/ }).click();
    const chat = customer.getByRole("dialog", { name: "Support" });
    await expect(chat).toContainText("Don't share card details");
    await chat.getByLabel("Your message").fill("Where is my order?");
    await chat.getByRole("button", { name: "Send" }).click();
    await expect(chat.getByRole("list", { name: "Messages" }).getByRole("listitem").last()).toContainText("Your latest order #");
    await chat.getByLabel("Your message").fill("I want to talk to an operator");
    await chat.getByLabel("Your message").press("Enter");
    await expect(chat).toContainText("An operator will reply here soon.");
    await chat.getByRole("button", { name: "Close" }).click();

    // --- admin: the waiting chat, answer it
    const page = await signIn(browser, "admin@damdi.kz");
    await expect(page.getByRole("link", { name: /Support/ }).getByLabel(/waiting/)).toBeVisible();
    await page.getByRole("link", { name: /Support/ }).click();
    await page.getByRole("article", { name: "Chat with Aigerim Customer" }).getByRole("button").click();
    const drawer = page.getByRole("dialog", { name: "Support conversation" });
    await expect(drawer).toContainText("I want to talk to an operator");
    await expect(drawer).toContainText("Needs operator");
    await drawer.getByLabel("Reply").fill("Hi Aigerim, I'm checking your order now.");
    await drawer.getByRole("button", { name: "Send reply" }).click();
    await expect(drawer).toContainText("With operator");

    // --- customer: a dot on the closed chat; the reply signed "Operator"; the bot stays silent
    await customer.reload();
    await expect(customer.getByRole("button", { name: "Support chat, new reply" })).toBeVisible();
    await customer.getByRole("button", { name: /^Support chat/ }).click();
    await expect(chat).toContainText("Hi Aigerim, I'm checking your order now.");
    await expect(chat).toContainText("Operator");
    await expect(chat).toContainText("You're talking to an operator.");
    await chat.getByLabel("Your message").fill("Thank you!");
    await chat.getByRole("button", { name: "Send" }).click();
    await expect(chat.getByRole("list", { name: "Messages" }).getByRole("listitem").last()).toContainText("Thank you!");
    await chat.getByRole("button", { name: "Close" }).click();
    await expect(customer.getByRole("button", { name: "Support chat" })).toBeVisible();   // own message: no dot

    // --- admin: the customer's answer, then back to the bot
    await expect(drawer).toContainText("Thank you!");          // polled
    await drawer.getByRole("button", { name: "Hand back to the bot" }).click();
    await expect(drawer.getByText("Bot", { exact: true })).toBeVisible();
  } finally {
    await handBack();
  }
});

test("courier reaches an operator directly and retries are safe", async ({ request }) => {
  const headers = bearer(await login(request, "courier@damdi.kz"));
  const admin = bearer(await login(request, "admin@damdi.kz"));
  const requestId = crypto.randomUUID();
  const data = { text: "Delivery help " + requestId, requestId };
  const submit = () => request.post("/api/support/messages", { headers, data });
  const responses = await Promise.all([submit(), submit()]);
  for (const response of responses) expect(response.status()).toBe(200);
  const chat = await (await request.get("/api/support/conversation", { headers })).json();
  expect(["NEEDS_HUMAN", "HUMAN"]).toContain(chat.status);
  expect(chat.messages.filter((m: { text: string }) => m.text === data.text)).toHaveLength(1);
  const reply = { text: "On it " + requestId, requestId: crypto.randomUUID() };
  for (let i = 0; i < 2; ++i) {
    const r = await request.post(`/api/admin/support/${chat.id}/messages`, { headers: admin, data: reply });
    expect(r.status()).toBe(200);
    expect((await r.json()).customerRole).toBe("COURIER");
  }
  const saved = await (await request.get("/api/support/conversation", { headers })).json();
  expect(saved.messages.filter((m: { text: string }) => m.text === reply.text)).toHaveLength(1);
  await request.post(`/api/admin/support/${chat.id}/hand-back`, { headers: admin });
});

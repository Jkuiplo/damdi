import { describe, expect, it } from "vitest";
import type { SupportMessage } from "../api/types";
import { hasUnread } from "./supportUnread";

const msg = (id: string, author: SupportMessage["author"]): SupportMessage =>
  ({ id, author, authorName: null, text: id, createdAt: "2026-12-09T08:00:00Z" });

describe("hasUnread", () => {
  it("nothing to read in an empty or customer-only chat", () => {
    expect(hasUnread([], null)).toBe(false);
    expect(hasUnread([msg("a", "CUSTOMER")], null)).toBe(false);
  });
  it("a reply the customer has not seen", () => {
    expect(hasUnread([msg("a", "CUSTOMER"), msg("b", "ADMIN")], null)).toBe(true);
    expect(hasUnread([msg("a", "CUSTOMER"), msg("b", "BOT"), msg("c", "CUSTOMER"), msg("d", "ADMIN")], "b")).toBe(true);
  });
  it("seen replies and the customer's own newer messages are not unread", () => {
    expect(hasUnread([msg("a", "CUSTOMER"), msg("b", "BOT")], "b")).toBe(false);
    expect(hasUnread([msg("a", "CUSTOMER"), msg("b", "BOT"), msg("c", "CUSTOMER")], "b")).toBe(false);
  });
});

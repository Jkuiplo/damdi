import { describe, expect, it } from "vitest";
import { isPhoneOrEmail } from "./contact";

describe("isPhoneOrEmail", () => {
  it("accepts phones in the usual Kazakh formats and emails", () => {
    for (const ok of ["+7 701 555 01 01", "8 (701) 555-01-01", "87015550101", "chef@baursak.kz", " a@b.kz "]) {
      expect(isPhoneOrEmail(ok), ok).toBe(true);
    }
  });
  it("refuses everything else", () => {
    for (const bad of ["", "123", "call me", "chef@baursak", "a b@c.kz", "+7 701 555 01 01 ext"]) {
      expect(isPhoneOrEmail(bad), bad).toBe(false);
    }
  });
});

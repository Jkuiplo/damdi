import { describe, expect, it } from "vitest";
import type { DishRatings } from "../api/types";
import { orderToAsk, ratingText } from "./ratings";

const order = (orderId: string, canRate = true): DishRatings => ({
  orderId, restaurantName: "Tandyr & Co", deliveredAt: "2026-12-01T10:00:00Z", rateUntil: "2026-12-15T10:00:00Z",
  canRate, dishes: [{ menuItemId: "m1", name: "Beef samsa", stars: null }],
});

describe("ratingText", () => {
  it("shows one decimal, or New below three ratings", () => {
    expect(ratingText({ count: 23, average: 4.567 })).toBe("4.6");
    expect(ratingText({ count: 2, average: null })).toBe("New");
    expect(ratingText(undefined)).toBe("New");
  });
});

describe("orderToAsk", () => {
  it("asks about the newest order that is still open and not dismissed", () => {
    expect(orderToAsk([order("a"), order("b")], [])?.orderId).toBe("a");
    expect(orderToAsk([order("a"), order("b")], ["a"])?.orderId).toBe("b");
    expect(orderToAsk([order("a", false)], [])).toBeUndefined();
    expect(orderToAsk(undefined, [])).toBeUndefined();
  });
});

import { describe, expect, it } from "vitest";
import { arrivals } from "./newOrders";

describe("arrivals", () => {
  it("does not alert for orders already waiting when the page opens", () => {
    expect(arrivals(null, ["a", "b"]).arrived).toEqual([]);
  });

  it("finds a new order even when the number of waiting orders did not change", () => {
    const first = arrivals(null, ["a"]);
    // "a" was accepted, "b" arrived: still one waiting order
    expect(arrivals(first.known, ["b"]).arrived).toEqual(["b"]);
  });

  it("reports each order once", () => {
    const first = arrivals(new Set(["a"]), ["a", "b"]);
    expect(first.arrived).toEqual(["b"]);
    expect(arrivals(first.known, ["a", "b"]).arrived).toEqual([]);
  });

  it("an order that left the list and is still known does not alert again", () => {
    const k = arrivals(new Set(["a"]), []).known;
    expect(arrivals(k, ["a"]).arrived).toEqual([]);
  });
});

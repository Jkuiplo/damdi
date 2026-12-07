import { describe, expect, it } from "vitest";
import { lerp, roundForRoute } from "./geo";
import { money, km } from "./format";

describe("geo", () => {
  it("interpolates between two points", () => {
    expect(lerp({ lat: 0, lng: 0 }, { lat: 10, lng: 20 }, 0.5)).toEqual({ lat: 5, lng: 10 });
  });
  it("rounds to about 100 m", () => {
    expect(roundForRoute({ lat: 43.25678, lng: 76.94449 })).toEqual({ lat: 43.257, lng: 76.944 });
  });
});

describe("format", () => {
  it("formats minor units as tenge", () => {
    expect(money(290000).replace(/\s/g, " ")).toBe("2 900 ₸");
    expect(money(null)).toBe("—");
  });
  it("formats distances", () => {
    expect(km(450)).toBe("450 m");
    expect(km(2309.4)).toBe("2.3 km");
  });
});

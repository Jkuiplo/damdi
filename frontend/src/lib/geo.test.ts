import { describe, expect, it } from "vitest";
import { distanceKm, lerp, roundForRoute } from "./geo";
import { money, km } from "./format";

describe("geo", () => {
  it("interpolates between two points", () => {
    expect(lerp({ lat: 0, lng: 0 }, { lat: 10, lng: 20 }, 0.5)).toEqual({ lat: 5, lng: 10 });
  });
  it("rounds to about 100 m", () => {
    expect(roundForRoute({ lat: 51.16768, lng: 71.42349 })).toEqual({ lat: 51.168, lng: 71.423 });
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

describe("distanceKm", () => {
  it("is about 970 km from Astana to Almaty", () => {
    expect(distanceKm({ lat: 51.128, lng: 71.43 }, { lat: 43.238, lng: 76.946 })).toBeGreaterThan(955);
    expect(distanceKm({ lat: 51.128, lng: 71.43 }, { lat: 43.238, lng: 76.946 })).toBeLessThan(985);
  });
  it("is zero for the same point", () => {
    expect(distanceKm({ lat: 51.1, lng: 71.4 }, { lat: 51.1, lng: 71.4 })).toBe(0);
  });
});

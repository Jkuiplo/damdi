import { describe, expect, it } from "vitest";
import type { Restaurant } from "../api/types";
import { hoursSummary, openLabel, weekRows } from "./openingHours";

const base: Restaurant = {
  id: "r", name: "R", description: null, cuisine: "C", address: "A", lat: 0, lng: 0, imageUrl: null,
  avgPrepMinutes: 20, active: true, phone: null, openingHours: [], acceptingOrders: true, openNow: true, opensAt: null,
};
// Tuesday 2026-12-08 17:00 UTC = 22:00 in Astana (UTC+5)
const now = new Date("2026-12-08T17:00:00Z");
const tz = "Asia/Almaty";

describe("openLabel", () => {
  it("says open, paused or hidden", () => {
    expect(openLabel(base, now, tz)).toBe("Open now");
    expect(openLabel({ ...base, openNow: false, acceptingOrders: false }, now, tz)).toBe("Not taking orders right now");
    expect(openLabel({ ...base, active: false, openNow: false }, now, tz)).toBe("Hidden");
  });

  it("gives the next opening in the city's time, with the day when it is not today", () => {
    // 23:30 local today
    expect(openLabel({ ...base, openNow: false, opensAt: "2026-12-08T18:30:00Z" }, now, tz)).toBe("Closed · opens at 23:30");
    // 10:00 local tomorrow
    expect(openLabel({ ...base, openNow: false, opensAt: "2026-12-09T05:00:00Z" }, now, tz)).toBe("Closed · opens Wed 10:00");
  });
});

describe("weekly hours", () => {
  it("lists every day, Monday first, including past midnight and closed days", () => {
    const rows = weekRows([{ day: 1, opens: "10:00", closes: "22:00" }, { day: 5, opens: "18:00", closes: "02:00" },
      { day: 7, opens: "00:00", closes: "00:00" }]);
    expect(rows.map((r) => `${r.day} ${r.text}`)).toEqual([
      "Mon 10:00–22:00", "Tue Closed", "Wed Closed", "Thu Closed", "Fri 18:00–02:00", "Sat Closed", "Sun 24 hours"]);
  });

  it("summarises a regular week in one line", () => {
    expect(hoursSummary([])).toBe("Open 24/7");
    const every = [1, 2, 3, 4, 5, 6, 7].map((day) => ({ day, opens: "08:00", closes: "20:00" }));
    expect(hoursSummary(every)).toBe("Every day 08:00–20:00");
    expect(hoursSummary(every.slice(1))).toBeNull();
  });
});

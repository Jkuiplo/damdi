// How a restaurant's open/closed state and weekly hours are shown. Whether it IS open is
// decided by restaurant-service (openNow, opensAt); this file only turns that into words, in
// the city's time zone (a customer's phone may be set to another zone).
import type { OpeningHours, Restaurant } from "../api/types";
import { runtimeConfig } from "./runtimeConfig";

export const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

const fmt = (options: Intl.DateTimeFormatOptions, timeZone: string) =>
  new Intl.DateTimeFormat("en-GB", { ...options, timeZone });

/** "Open now", "Paused", "Closed · opens at 10:00", "Closed · opens Tue 10:00", "Closed", "Hidden" */
export function openLabel(r: Restaurant, now = new Date(), timeZone = runtimeConfig().timezone): string {
  if (!r.active) return "Hidden";
  if (r.openNow) return "Open now";
  if (!r.acceptingOrders) return "Not taking orders right now";
  if (!r.opensAt) return "Closed";
  const opens = new Date(r.opensAt);
  const day = fmt({ year: "numeric", month: "2-digit", day: "2-digit" }, timeZone);
  const time = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, timeZone).format(opens);
  return day.format(opens) === day.format(now)
    ? `Closed · opens at ${time}`
    : `Closed · opens ${fmt({ weekday: "short" }, timeZone).format(opens)} ${time}`;
}

/** One line per weekday, Monday first: "10:00–22:00", "18:00–02:00", "24 hours" or "Closed". */
export function weekRows(hours: OpeningHours[]): { day: string; text: string }[] {
  return DAY_NAMES.map((day, i) => {
    const h = hours.find((x) => x.day === i + 1);
    if (!h) return { day, text: "Closed" };
    if (h.opens === "00:00" && h.closes === "00:00") return { day, text: "24 hours" };
    return { day, text: `${h.opens}–${h.closes}` };
  });
}

/** A one-line summary for cards: "Every day 10:00–22:00", "Open 24/7", or null (shown per day instead). */
export function hoursSummary(hours: OpeningHours[]): string | null {
  if (hours.length === 0) return "Open 24/7";
  const rows = weekRows(hours);
  if (rows.every((r) => r.text === rows[0].text)) {
    return rows[0].text === "24 hours" ? "Open 24/7" : `Every day ${rows[0].text}`;
  }
  return null;
}

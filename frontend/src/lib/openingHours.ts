import { language, tr } from "../i18n";
// How a restaurant's open/closed state and weekly hours are shown. Whether it IS open is
// decided by restaurant-service (openNow, opensAt); this file only turns that into words, in
// the city's time zone (a customer's phone may be set to another zone).
import type { OpeningHours, Restaurant } from "../api/types";
import { runtimeConfig } from "./runtimeConfig";

export const DAY_NAMES = [tr("Mon"), tr("Tue"), tr("Wed"), tr("Thu"), tr("Fri"), tr("Sat"), tr("Sun")];

const fmt = (options: Intl.DateTimeFormatOptions, timeZone: string) =>
  new Intl.DateTimeFormat(language(), { ...options, timeZone });

/** "Open now", "Paused", "Closed · opens at 10:00", "Closed · opens Tue 10:00", "Closed", "Hidden" */
export function openLabel(r: Restaurant, now = new Date(), timeZone = runtimeConfig().timezone): string {
  if (!r.active) return tr("Hidden");
  if (r.openNow) return tr("Open now");
  if (!r.acceptingOrders) return tr("Not taking orders right now");
  if (!r.opensAt) return tr("Closed");
  const opens = new Date(r.opensAt);
  const day = fmt({ year: "numeric", month: "2-digit", day: "2-digit" }, timeZone);
  const time = fmt({ hour: "2-digit", minute: "2-digit", hourCycle: "h23" }, timeZone).format(opens);
  return day.format(opens) === day.format(now)
    ? tr("Closed · opens at {{v0}}", { v0: time })
    : tr("Closed · opens {{v0}} {{v1}}", { v0: fmt({ weekday: "short" }, timeZone).format(opens), v1: time });
}

/** One line per weekday, Monday first: "10:00–22:00", "18:00–02:00", tr("24 hours") or "Closed". */
export function weekRows(hours: OpeningHours[]): { day: string; text: string }[] {
  return DAY_NAMES.map((day, i) => {
    const h = hours.find((x) => x.day === i + 1);
    if (!h) return { day, text: tr("Closed") };
    if (h.opens === "00:00" && h.closes === "00:00") return { day, text: tr("24 hours") };
    return { day, text: `${h.opens}–${h.closes}` };
  });
}

/** A one-line summary for cards: "Every day 10:00–22:00", "Open 24/7", or null (shown per day instead). */
export function hoursSummary(hours: OpeningHours[]): string | null {
  if (hours.length === 0) return tr("Open 24/7");
  const rows = weekRows(hours);
  if (rows.every((r) => r.text === rows[0].text)) {
    return rows[0].text === tr("24 hours") ? tr("Open 24/7") : tr("Every day {{v0}}", { v0: rows[0].text });
  }
  return null;
}

import { runtimeConfig } from "./runtimeConfig";
import { decimal, language, tr } from "../i18n";
// Money is stored in minor units (tiyn) everywhere; only the UI divides by 100.
const tenge = new Intl.NumberFormat(language(), { maximumFractionDigits: 0 });

export function money(minor: number | null | undefined): string {
  if (minor == null) return "—";
  return `${tenge.formatToParts(minor / 100).map(p => p.type === "group" ? "\u00a0" : p.value).join("")} ₸`;
}

export function shortTime(iso: string): string {
  return new Date(iso).toLocaleTimeString(language(), { timeZone: runtimeConfig().timezone, hour: "2-digit", minute: "2-digit" });
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString(language(), { timeZone: runtimeConfig().timezone, day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function shortDate(isoDate: string): string {
  // Chromium builds with reduced locale data can render Kazakh months as "M11".
  if (language() === "kk") return isoDate.slice(8, 10) + "." + isoDate.slice(5, 7);
  return new Date(isoDate + "T12:00:00Z").toLocaleDateString(language(), { timeZone: runtimeConfig().timezone, day: "numeric", month: "short" });
}

export function minutes(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60));
  return tr("{{v0}} min", { v0: m });
}

export function km(meters: number): string {
  return meters < 1000 ? tr("{{v0}} m", { v0: Math.round(meters) }) : tr("{{v0}} km", { v0: decimal(meters / 1000) });
}

export function shortId(id: string): string {
  return id.slice(0, 8).toUpperCase();
}

// Money is stored in minor units (tiyn) everywhere; only the UI divides by 100.
const tenge = new Intl.NumberFormat("ru-RU", { maximumFractionDigits: 0 });

export function money(minor: number | null | undefined): string {
  if (minor == null) return "—";
  return `${tenge.format(minor / 100)} ₸`;
}

export function shortTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export function dateTime(iso: string): string {
  return new Date(iso).toLocaleString([], { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function shortDate(isoDate: string): string {
  return new Date(isoDate + "T00:00:00").toLocaleDateString([], { day: "numeric", month: "short" });
}

export function minutes(seconds: number): string {
  const m = Math.max(1, Math.round(seconds / 60));
  return `${m} min`;
}

export function km(meters: number): string {
  return meters < 1000 ? `${Math.round(meters)} m` : `${(meters / 1000).toFixed(1)} km`;
}

export function shortId(id: string): string {
  return id.slice(0, 8).toUpperCase();
}

// Settings that differ per environment are read at runtime from /config.json
// (written by the nginx container from env vars at start-up), so one frontend
// image works everywhere: nothing environment-specific is baked into the build.

export interface RuntimeConfig {
  supportedLanguages: string;
  defaultLanguage: string;
  mapProvider: string;
  mapTileUrl: string;
  mapAttribution: string;
  mapCenter: [number, number]; // [lng, lat]
  mapZoom: number;
  city: string;
  /** max straight-line km from restaurant to drop-off; the server enforces the same value */
  maxDeliveryKm: number;
  /** the city's IANA time zone: opening hours are shown in it, wherever the browser is */
  timezone: string;
}

const defaults: RuntimeConfig = {
  supportedLanguages: "ru,kk,en",
  defaultLanguage: "ru",
  mapProvider: "osm",
  mapTileUrl: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  mapAttribution: "© OpenStreetMap contributors",
  mapCenter: [71.43, 51.145], // Astana
  mapZoom: 12,
  city: "Astana",
  maxDeliveryKm: 15,
  timezone: "Asia/Almaty",
};

let current: RuntimeConfig = defaults;

export async function loadRuntimeConfig(): Promise<void> {
  try {
    const res = await fetch("/config.json", { cache: "no-store" });
    if (res.ok) {
      current = { ...defaults, ...(await res.json()) };
    }
  } catch {
    // keep defaults: the app still works with OSM tiles
  }
}

export function runtimeConfig(): RuntimeConfig {
  return current;
}

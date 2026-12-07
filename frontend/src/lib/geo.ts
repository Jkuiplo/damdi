export interface LatLng {
  lat: number;
  lng: number;
}

/** Linear interpolation between two positions (fine for the few metres between polls). */
export function lerp(a: LatLng, b: LatLng, t: number): LatLng {
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

/** Rounds to ~100 m so a route is only re-fetched when the courier really moved. */
export function roundForRoute(p: LatLng): LatLng {
  return { lat: Math.round(p.lat * 1000) / 1000, lng: Math.round(p.lng * 1000) / 1000 };
}

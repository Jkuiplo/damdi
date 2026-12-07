import { useQuery } from "@tanstack/react-query";
import { route as fetchRoute } from "../api/endpoints";
import { POLL } from "../config";
import { roundForRoute, type LatLng } from "../lib/geo";

/**
 * Road route between two points via our backend (/api/routes). Coordinates are
 * rounded to ~100 m for the cache key, so a moving courier does not trigger a
 * routing call on every poll; the route refreshes at most every POLL.routeRefresh.
 */
export function useRoute(from: LatLng | null, to: LatLng | null) {
  const a = from && roundForRoute(from);
  const b = to && roundForRoute(to);
  return useQuery({
    queryKey: ["route", a?.lat, a?.lng, b?.lat, b?.lng],
    queryFn: () => fetchRoute(from!, to!),
    enabled: !!from && !!to,
    staleTime: POLL.routeRefresh,
    placeholderData: (prev) => prev, // keep the old line while the new one loads
  });
}

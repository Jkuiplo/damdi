import { useQuery } from "@tanstack/react-query";
import { tracking } from "../api/endpoints";
import type { Order, Route } from "../api/types";
import { POLL } from "../config";
import type { LatLng } from "../lib/geo";
import { useAnimatedPosition } from "./useAnimatedPosition";
import { useRoute } from "./useRoute";

export interface LiveDelivery {
  pickup: LatLng;
  dropoff: LatLng;
  courier: LatLng | null;      // animated position
  courierName: string | null;
  heading: number | null;
  /** legs to draw: courier->restaurant (before pickup) and restaurant/courier->customer */
  routes: Route[];
  etaSeconds: number | null;
  distanceMeters: number | null;
  phase: "preparing" | "to-restaurant" | "to-customer" | "done";
}

/**
 * Everything the live map needs for one order:
 *  - polls the courier position every POLL.tracking ms (once a courier is assigned)
 *  - picks the route legs for the current phase
 *  - computes the ETA from the routing durations (+ remaining kitchen time)
 */
export function useLiveDelivery(order: Order): LiveDelivery {
  const pickup = { lat: order.pickupLat, lng: order.pickupLng };
  const dropoff = { lat: order.dropoffLat, lng: order.dropoffLng };
  const finished = order.status === "DELIVERED" || order.status === "CANCELLED";

  const live = useQuery({
    queryKey: ["tracking", order.id, order.courierId],
    queryFn: () => tracking(order.id),
    enabled: !!order.courierId && !finished,
    refetchInterval: POLL.tracking,
  });
  const point = live.data?.courierLocation;
  const loc = !finished && order.courierId && point && Date.now() - Date.parse(point.updatedAt) <= 90_000
    ? point : null;
  const courier = useAnimatedPosition(loc ? { lat: loc.lat, lng: loc.lng } : null, POLL.tracking);

  const pickedUp = order.status === "PICKED_UP";
  const phase: LiveDelivery["phase"] = finished ? "done"
    : pickedUp ? "to-customer"
    : order.courierId && loc ? "to-restaurant"
    : "preparing";

  // Route legs (raw, non-animated courier position for the request; useRoute rounds it).
  const courierRaw = loc ? { lat: loc.lat, lng: loc.lng } : null;
  const toRestaurant = useRoute(phase === "to-restaurant" ? courierRaw : null, pickup);
  const toCustomer = useRoute(
    phase === "done" ? null : phase === "to-customer" ? courierRaw : pickup,
    dropoff,
  );

  const routes = [toRestaurant.data, toCustomer.data].filter((r): r is Route => !!r);
  const remainingPrep = Math.max(
    0, (new Date(order.createdAt).getTime() + order.prepMinutes * 60_000 - Date.now()) / 1000);

  let etaSeconds: number | null = null;
  if (phase === "to-customer" && toCustomer.data) {
    etaSeconds = toCustomer.data.durationSeconds;
  } else if (phase === "to-restaurant" && toRestaurant.data && toCustomer.data) {
    // courier must reach the restaurant AND the food must be ready
    etaSeconds = Math.max(toRestaurant.data.durationSeconds, remainingPrep) + toCustomer.data.durationSeconds;
  } else if (phase === "preparing" && toCustomer.data) {
    etaSeconds = remainingPrep + toCustomer.data.durationSeconds;
  }

  return {
    pickup,
    dropoff,
    courier,
    courierName: live.data?.courierName ?? null,
    heading: loc?.heading ?? null,
    routes,
    etaSeconds,
    distanceMeters: toCustomer.data?.distanceMeters ?? null,
    phase,
  };
}

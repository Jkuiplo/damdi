import type { Order } from "../api/types";
import { BaseMap } from "./BaseMap";
import { CourierMarker, DropoffPin, PickupPin } from "./Pins";
import { RouteLine } from "./RouteLine";
import type { LiveDelivery } from "./useLiveDelivery";

/** Map of one delivery: pickup, drop-off, animated courier and the road route. */
export function DeliveryMap({ live, order, className }: { live: LiveDelivery; order: Order; className?: string }) {
  // Fit to the two fixed points only, not to every courier animation frame (the map would jitter).
  const fit = [live.pickup, live.dropoff];
  return (
    <BaseMap fitTo={fit} className={className} key={order.id}>
      {live.routes.map((r, i) => <RouteLine key={`${i}-${r.approximate}`} id={`route-${i}`} route={r} />)}
      <PickupPin at={live.pickup} />
      <DropoffPin at={live.dropoff} />
      {live.courier && live.phase !== "done" && <CourierMarker at={live.courier} heading={live.heading} />}
    </BaseMap>
  );
}

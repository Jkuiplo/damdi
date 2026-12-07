import { Marker } from "react-map-gl/maplibre";
import { Bike, Home, Store } from "lucide-react";
import type { LatLng } from "../lib/geo";

function Pin({ at, color, label, children }: { at: LatLng; color: string; label: string; children: React.ReactNode }) {
  return (
    <Marker longitude={at.lng} latitude={at.lat} anchor="bottom">
      <div className="flex flex-col items-center" aria-label={label} title={label}>
        <div className={`flex size-9 items-center justify-center rounded-full border-2 border-white shadow-md ${color}`}>
          {children}
        </div>
        <div className={`-mt-1 size-2.5 rotate-45 ${color}`} />
      </div>
    </Marker>
  );
}

export const PickupPin = ({ at }: { at: LatLng }) => (
  <Pin at={at} color="bg-ink text-white" label="Restaurant (pickup)"><Store className="size-4" /></Pin>
);

export const DropoffPin = ({ at }: { at: LatLng }) => (
  <Pin at={at} color="bg-accent text-ink" label="Delivery address"><Home className="size-4" /></Pin>
);

/** The courier, drawn at an already-animated position (see useAnimatedPosition). */
export function CourierMarker({ at, heading }: { at: LatLng; heading?: number | null }) {
  return (
    <Marker longitude={at.lng} latitude={at.lat} anchor="center">
      <div className="relative" aria-label="Courier" title="Courier">
        <span className="absolute inset-0 -m-2 animate-ping rounded-full bg-primary/40" />
        <div
          className="relative flex size-10 items-center justify-center rounded-full border-[3px] border-white bg-primary text-ink shadow-lg"
          style={heading != null ? { boxShadow: "0 4px 14px rgba(31,181,163,.5)" } : undefined}
        >
          <Bike className="size-5" />
        </div>
      </div>
    </Marker>
  );
}

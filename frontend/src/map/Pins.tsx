import { tr } from "../i18n";
import { Marker } from "react-map-gl/maplibre";
import { Bike, Home, Store } from "lucide-react";
import type { LatLng } from "../lib/geo";

function Pin({ at, color, label, children }: { at: LatLng; color: string; label: string; children: React.ReactNode }) {
  return (
    <Marker longitude={at.lng} latitude={at.lat} anchor="bottom">
      <div className="flex flex-col items-center" aria-label={label} title={label}>
        <div className={`flex size-9 items-center justify-center rounded-full border-2 border-surface shadow-[var(--shadow-hover)] ${color}`}>
          {children}
        </div>
        <div className={`-mt-1 size-2.5 rotate-45 ${color}`} />
      </div>
    </Marker>
  );
}

export const PickupPin = ({ at }: { at: LatLng }) => (
  <Pin at={at} color="bg-ink text-on-dark" label={tr("Restaurant (pickup)")}><Store className="size-4" aria-hidden /></Pin>
);

export const DropoffPin = ({ at }: { at: LatLng }) => (
  <Pin at={at} color="bg-action text-on-action" label={tr("Delivery address")}><Home className="size-4" aria-hidden /></Pin>
);

/** The courier, drawn at an already-animated position (see useAnimatedPosition). */
export function CourierMarker({ at, heading }: { at: LatLng; heading?: number | null }) {
  return (
    <Marker longitude={at.lng} latitude={at.lat} anchor="center">
      <div className="relative" aria-label={tr("Courier")} title={tr("Courier")}>
        <span className="absolute inset-0 -m-2 rounded-full bg-action/30 motion-safe:animate-ping" />
        <div
          className={`relative flex size-10 items-center justify-center rounded-full border-[3px] border-surface bg-ink text-on-dark ${
            heading != null ? "shadow-[var(--shadow-overlay)]" : "shadow-[var(--shadow-hover)]"}`}
        >
          <Bike className="size-5" aria-hidden />
        </div>
      </div>
    </Marker>
  );
}

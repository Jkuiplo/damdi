import { tr } from "../i18n";
import type { ReactNode } from "react";
import { Marker } from "react-map-gl/maplibre";
import type { LatLng } from "../lib/geo";
import { BaseMap } from "./BaseMap";
import { DropoffPin } from "./Pins";

/** Click (or drag the pin) to choose where the order goes. */
export function LocationPicker({ value, onChange, className, children, alsoShow = [] }: {
  value: LatLng;
  /** other points to keep in view, e.g. the restaurant */
  alsoShow?: LatLng[];
  onChange: (p: LatLng) => void;
  className?: string;
  children?: ReactNode; // extra markers, e.g. the restaurant
}) {
  return (
    <BaseMap fitTo={[value, ...alsoShow]} onClick={onChange} className={className}>
      {children}
      <DropoffPin at={value} />
      <Marker longitude={value.lng} latitude={value.lat} draggable anchor="bottom"
        onDragEnd={(e) => onChange({ lat: e.lngLat.lat, lng: e.lngLat.lng })}>
        <div className="size-9 cursor-grab opacity-0" aria-label={tr("Drag to move the delivery pin")} />
      </Marker>
    </BaseMap>
  );
}

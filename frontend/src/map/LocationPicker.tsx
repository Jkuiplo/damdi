import { Marker } from "react-map-gl/maplibre";
import type { LatLng } from "../lib/geo";
import { BaseMap } from "./BaseMap";
import { DropoffPin } from "./Pins";

/** Click (or drag the pin) to choose where the order goes. */
export function LocationPicker({ value, onChange, className }: {
  value: LatLng;
  onChange: (p: LatLng) => void;
  className?: string;
}) {
  return (
    <BaseMap fitTo={[value]} onClick={onChange} className={className}>
      <DropoffPin at={value} />
      <Marker longitude={value.lng} latitude={value.lat} draggable anchor="bottom"
        onDragEnd={(e) => onChange({ lat: e.lngLat.lat, lng: e.lngLat.lng })}>
        <div className="size-9 cursor-grab opacity-0" aria-label="Drag to move the delivery pin" />
      </Marker>
    </BaseMap>
  );
}

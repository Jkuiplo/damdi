import { Layer, Source } from "react-map-gl/maplibre";
import type { Route } from "../api/types";
import { useDark } from "../lib/theme";
import { token } from "../lib/tokens";

/** The real road geometry from the routing API, drawn as a polyline (dashed if only approximate). */
export function RouteLine({ route, id = "route" }: { route: Route; id?: string }) {
  useDark(); // the colors below are read again when the theme changes
  const data = {
    type: "Feature" as const,
    properties: {},
    geometry: { type: "LineString" as const, coordinates: route.coordinates },
  };
  return (
    <Source id={id} type="geojson" data={data}>
      {/* a casing in the page color under the line keeps it readable on any tile */}
      <Layer id={`${id}-casing`} type="line" paint={{ "line-color": token("map-route-casing"), "line-width": 8, "line-opacity": 0.9 }}
        layout={{ "line-cap": "round", "line-join": "round" }} />
      <Layer id={`${id}-line`} type="line"
        paint={{
          "line-color": token("link"),
          "line-width": 4.5,
          ...(route.approximate ? { "line-dasharray": [1.5, 1.5] } : {}),
        }}
        layout={{ "line-cap": "round", "line-join": "round" }} />
    </Source>
  );
}

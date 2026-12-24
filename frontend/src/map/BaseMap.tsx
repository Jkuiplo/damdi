import { tr } from "../i18n";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import Map, { NavigationControl, type MapRef } from "react-map-gl/maplibre";
import { setWorkerUrl, type StyleSpecification } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// MapLibre 6 loads its tile worker from a file next to its own module. Bundlers don't
// copy that file automatically, so we ship it as an asset and say where it is.
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { runtimeConfig } from "../lib/runtimeConfig";
import { useDark } from "../lib/theme";
import type { LatLng } from "../lib/geo";

setWorkerUrl(workerUrl);

/**
 * The map as a normal block element in the page (never an iframe or overlay).
 * Tiles come from the provider in /config.json (OSM by default, 2GIS optional),
 * so switching providers is configuration, not code.
 */
export function BaseMap({
  fitTo, className = "h-80", children, onClick, interactive = true,
}: {
  /** points that must be visible; the view re-fits when this list's identity changes */
  fitTo: LatLng[];
  className?: string;
  children?: ReactNode;
  onClick?: (p: LatLng) => void;
  interactive?: boolean;
}) {
  const cfg = runtimeConfig();
  const ref = useRef<MapRef>(null);
  const dark = useDark();

  const style = useMemo<StyleSpecification>(() => ({
    version: 8,
    sources: {
      base: { type: "raster", tiles: [cfg.mapTileUrl], tileSize: 256, attribution: cfg.mapAttribution, maxzoom: 19 },
    },
    layers: [{
      id: "base", type: "raster", source: "base",
      // The tiles are light only. In the dark theme they are turned grey and inverted (min above max).
      paint: dark ? { "raster-saturation": -1, "raster-brightness-min": 0.95, "raster-brightness-max": 0 } : {},
    }],
  }), [cfg.mapTileUrl, cfg.mapAttribution, dark]);

  // Frame all points. Runs once the map has loaded, and again whenever the points move.
  const fit = (duration: number) => {
    const map = ref.current;
    if (!map || fitTo.length === 0) return;
    if (fitTo.length === 1) {
      map.easeTo({ center: [fitTo[0].lng, fitTo[0].lat], zoom: 14, duration });
      return;
    }
    const lngs = fitTo.map((p) => p.lng);
    const lats = fitTo.map((p) => p.lat);
    map.fitBounds(
      [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]],
      { padding: 60, duration, maxZoom: 15 },
    );
  };
  const key = fitTo.map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`).join("|");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => fit(600), [key]);
  const first = fitTo[0];
  const supported = useMemo(() => {
    const gl = document.createElement("canvas").getContext("webgl2");
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return !!gl;
  }, []);
  if (!supported) {
    return (
      <div className={`flex flex-col items-center justify-center gap-3 rounded-[var(--radius-card)] bg-surface-2 p-4 text-center text-sm ${className}`}>
        <p>{tr("Map unavailable. Enable WebGL 2 or open another browser.")}</p>
        {first && <a target="_blank" rel="noreferrer" className="font-semibold text-link"
          href={`https://www.openstreetmap.org/?mlat=${first.lat}&mlon=${first.lng}#map=15/${first.lat}/${first.lng}`}>OpenStreetMap ↗</a>}
      </div>
    );
  }
  return (
    <div className={`relative overflow-hidden rounded-[var(--radius-card)] border border-line-soft bg-placeholder ${className}`}>
      <Map
        ref={ref}
        mapStyle={style}
        initialViewState={{
          longitude: first?.lng ?? cfg.mapCenter[0],
          latitude: first?.lat ?? cfg.mapCenter[1],
          zoom: first ? 13 : cfg.mapZoom,
        }}
        interactive={interactive}
        style={{ width: "100%", height: "100%" }}
        onClick={onClick ? (e) => onClick({ lat: e.lngLat.lat, lng: e.lngLat.lng }) : undefined}
        attributionControl={{ compact: true }}
        onLoad={() => fit(0)}
      >
        {interactive && <NavigationControl position="top-right" showCompass={false} />}
        {children}
      </Map>
    </div>
  );
}

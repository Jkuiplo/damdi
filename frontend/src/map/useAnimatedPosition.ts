import { useEffect, useRef, useState } from "react";
import { distanceKm, lerp, type LatLng } from "../lib/geo";

/**
 * Positions arrive every few seconds; jumping the marker looks broken. This hook
 * glides from the shown position to each new target over `durationMs`
 * (about one poll interval) with requestAnimationFrame.
 */
export function useAnimatedPosition(target: LatLng | null, durationMs: number): LatLng | null {
  const [shown, setShown] = useState<LatLng | null>(target);
  const shownRef = useRef<LatLng | null>(target);

  useEffect(() => {
    if (!target) { shownRef.current = null; setShown(null); return; }
    const from = shownRef.current;
    if (!from || distanceKm(from, target) > 0.5) {
      shownRef.current = target;
      setShown(target);
      return;
    }
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / durationMs);
      const eased = t * (2 - t); // ease-out
      const p = lerp(from, target, eased);
      shownRef.current = p;
      setShown(p);
      if (t < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [target?.lat, target?.lng, durationMs]); // eslint-disable-line react-hooks/exhaustive-deps

  return target ? shown : null;
}

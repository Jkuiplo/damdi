import { tr } from "../../i18n";
import { useEffect, useRef, useState } from "react";
import { sendLocation } from "../../api/endpoints";
import { POLL } from "../../config";
import { geolocationErrorText, geolocationProblem } from "../../lib/geolocation";

export type ReporterState = "off" | "waiting" | "sharing" | "unavailable";

/**
 * While `enabled`, watches the device position and posts the latest fix to
 * courier-service every POLL.location ms. Sending on a fixed timer (not on every
 * GPS event) keeps the load on the backend predictable.
 * Desktop browsers often have no GPS: then use scripts/courier-sim for demos.
 */
export function useLocationReporter(enabled: boolean): { state: ReporterState; problem: string | null } {
  const [state, setState] = useState<ReporterState>("off");
  const [problem, setProblem] = useState<string | null>(null);
  const latest = useRef<GeolocationPosition | null>(null);

  useEffect(() => {
    if (!enabled) {
      setState("off");
      return;
    }
    const blocked = geolocationProblem();
    if (blocked) {
      setProblem(blocked);
      setState("unavailable");
      return;
    }
    setProblem(null);
    setState("waiting");
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        if (pos.coords.accuracy > 250) {
          if (!latest.current) setProblem(tr("Waiting for a more accurate GPS fix"));
          return;
        }
        latest.current = pos;
        setProblem(null);
        setState("sharing");
      },
      (err) => { setProblem(geolocationErrorText(err)); setState("unavailable"); },
      { enableHighAccuracy: true, maximumAge: 5_000 },
    );
    const timer = setInterval(() => {
      const p = latest.current;
      if (p && Date.now() - p.timestamp < 90_000) {
        sendLocation(p.coords.latitude, p.coords.longitude, p.coords.heading).catch(() => {
          // one lost update is fine: the next one follows in a few seconds
        });
      }
    }, POLL.location);
    return () => {
      latest.current = null;
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
    };
  }, [enabled]);

  return { state, problem };
}

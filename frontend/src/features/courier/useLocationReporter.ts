import { tr } from "../../i18n";
import { useEffect, useState } from "react";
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
    let latest: GeolocationPosition | null = null;
    let stopped = false;
    let sending = false;
    let seeking = false;
    let lastAttempt = -Infinity;
    let denied = false;
    const report = async () => {
      if (stopped || denied || sending || !latest || Date.now() - latest.timestamp > 30_000 ||
          performance.now() - lastAttempt < POLL.location) return;
      const { latitude, longitude, heading } = latest.coords;
      sending = true;
      lastAttempt = performance.now();
      try {
        await sendLocation(latitude, longitude, heading);
        if (!stopped && !denied && latest && Date.now() - latest.timestamp <= 30_000) {
          setProblem(null);
          setState("sharing");
        }
      } catch {
        if (!stopped && !denied) setState("waiting");
      } finally {
        sending = false;
      }
    };
    const accept = (pos: GeolocationPosition) => {
      if (stopped || denied || Date.now() - pos.timestamp > 30_000) return;
      if (pos.coords.accuracy > 250) {
        if (!latest) {
          setProblem(tr("Waiting for a more accurate GPS fix"));
          setState("unavailable");
        }
        return;
      }
      if (latest && latest.timestamp > pos.timestamp) return;
      latest = pos;
      void report();
    };
    const failed = (err: GeolocationPositionError) => {
      if (stopped) return;
      if (err.code === err.PERMISSION_DENIED) { denied = true; latest = null; }
      if (!latest || Date.now() - latest.timestamp > 30_000) {
        setProblem(geolocationErrorText(err));
        setState("unavailable");
      }
    };
    const watch = navigator.geolocation.watchPosition(accept, failed,
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 12000 });
    // Browsers may stop emitting watch events while the device is stationary.
    const tick = () => {
      if (denied || stopped) return;
      if (latest && Date.now() - latest.timestamp > 30_000) {
        latest = null;
        setState("waiting");
      }
      if (!seeking && (!latest || Date.now() - latest.timestamp >= 15_000)) {
        seeking = true;
        navigator.geolocation.getCurrentPosition(
          pos => { seeking = false; accept(pos); },
          err => { seeking = false; failed(err); },
          { enableHighAccuracy: false, maximumAge: 0, timeout: 10000 },
        );
      }
      void report();
    };
    const resume = () => { if (!document.hidden) tick(); };
    const timer = setInterval(tick, POLL.location);
    document.addEventListener("visibilitychange", resume);
    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", resume);
      navigator.geolocation.clearWatch(watch);
      clearInterval(timer);
    };
  }, [enabled]);

  return { state, problem };
}

import { tr } from "../i18n";
import type { LatLng } from "./geo";

/**
 * Browsers only give the device location to "secure" pages: HTTPS, or http://localhost.
 * Opening the app as http://192.168.x.x on a phone therefore cannot share location;
 * scripts/dev-https.sh turns on HTTPS for the local gateway (docs/README.md).
 */
export function geolocationProblem(): string | null {
  if (!("geolocation" in navigator)) return tr("This browser cannot share its location.");
  if (!window.isSecureContext) {
    return tr("Location sharing needs a secure (https://) page. Open the app over HTTPS to use it.");
  }
  return null;
}

/** Turns the browser's numeric error codes into a sentence a user can act on. */
export function geolocationErrorText(err: GeolocationPositionError): string {
  switch (err.code) {
    case err.PERMISSION_DENIED:
      return tr("Location access was blocked. Allow it for this site in the browser settings, or tap the map.");
    case err.TIMEOUT:
      return tr("Finding your location took too long. Try again, or tap the map.");
    default:
      return tr("Your location is not available right now (is location turned on?). Tap the map instead.");
  }
}

/** One-time position fix, e.g. for "use my location". */
export function currentPosition(): Promise<LatLng> {
  const problem = geolocationProblem();
  if (problem) return Promise.reject(new Error(problem));
  return new Promise((resolve, reject) => {
    const read = (precise: boolean) => navigator.geolocation.getCurrentPosition(
      (pos) => {
        if (pos.coords.accuracy > 250 || Date.now() - pos.timestamp > 15_000) {
          if (precise) read(false);
          else reject(new Error(tr("Location is too imprecise. Try again or choose the address on the map.")));
        } else resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      (err) => {
        if (precise && err.code !== err.PERMISSION_DENIED) read(false);
        else reject(new Error(geolocationErrorText(err)));
      },
      { enableHighAccuracy: precise, timeout: precise ? 10000 : 6000, maximumAge: 0 },
    );
    read(true);
  });
}

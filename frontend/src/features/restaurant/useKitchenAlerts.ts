import { tr } from "../../i18n";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { restaurantOrders } from "../../api/endpoints";
import { POLL } from "../../config";
import { playChime, soundUnlocked, unlockSound } from "../../lib/chime";
import { arrivals } from "../../lib/newOrders";

/** The chime plays again this often while an order is still waiting in "New". */
export const REPEAT_MS = 20_000;
const SOUND_KEY = "damdi.kitchenSound";

/**
 * New-order alerts for every staff page: polls the same query as the kitchen queue (one request,
 * shared cache), chimes and vibrates when an order arrives, repeats the chime while orders wait,
 * flashes the tab title. The sound choice is remembered on this device.
 */
export function useKitchenAlerts(restaurantId: string) {
  const { data } = useQuery({
    queryKey: ["kitchen", restaurantId],
    queryFn: () => restaurantOrders(restaurantId, true),
    refetchInterval: POLL.orders,
    refetchIntervalInBackground: true,   // keep alerting while the kitchen looks at another tab
  });
  const waiting = (data ?? []).filter((o) => o.status === "CREATED").map((o) => o.id);
  const waitingKey = waiting.join(",");

  const [soundWanted, setSoundWanted] = useState(() => localStorage.getItem(SOUND_KEY) === "on");
  // Sound chosen earlier but the browser wants a click first (after every page load).
  const [blocked, setBlocked] = useState(false);
  const known = useRef<Set<string> | null>(null);
  const lastChime = useRef(0);

  const chime = useCallback(() => {
    if (!soundWanted) return;
    if (playChime()) { lastChime.current = Date.now(); setBlocked(false); } else setBlocked(true);
  }, [soundWanted]);

  // arrivals: chime + vibrate at once
  useEffect(() => {
    if (!data) return;
    const next = arrivals(known.current, waitingKey ? waitingKey.split(",") : []);
    known.current = next.known;
    if (next.arrived.length > 0) {
      chime();
      navigator.vibrate?.([200, 100, 200]);
    }
  }, [data, waitingKey, chime]);

  // repeat while something waits
  const count = waiting.length;
  useEffect(() => {
    if (count === 0) return;
    const t = setInterval(() => { if (Date.now() - lastChime.current >= REPEAT_MS - 500) chime(); }, 1_000);
    return () => clearInterval(t);
  }, [count, chime]);

  // tab title: alternate while orders wait, restore afterwards
  useEffect(() => {
    if (count === 0) return;
    const original = document.title;
    let flip = false;
    const t = setInterval(() => {
      flip = !flip;
      document.title = flip ? tr("({{v0}}) New order{{v1}}!", { v0: count, v1: count > 1 ? "s" : "" }) : original;
    }, 1_500);
    return () => { clearInterval(t); document.title = original; };
  }, [count]);

  // after a reload with sound on: the first click anywhere unlocks it
  useEffect(() => {
    if (!soundWanted || soundUnlocked()) return;
    const onClick = () => { void unlockSound().then((ok) => setBlocked(!ok)); };
    window.addEventListener("pointerdown", onClick, { once: true });
    return () => window.removeEventListener("pointerdown", onClick);
  }, [soundWanted]);

  const toggleSound = useCallback(async () => {
    const on = !soundWanted;
    localStorage.setItem(SOUND_KEY, on ? "on" : "off");
    setSoundWanted(on);
    if (on) {
      const ok = await unlockSound();      // we are inside the click: allowed
      setBlocked(!ok);
      if (ok) { playChime(); lastChime.current = Date.now(); }   // a sample, so they know the sound
    } else {
      setBlocked(false);
    }
  }, [soundWanted]);

  return { waiting: count, soundOn: soundWanted, soundBlocked: soundWanted && blocked, toggleSound };
}

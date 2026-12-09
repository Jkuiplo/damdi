// Courier movement simulator for demos. Plays the courier app over the public API
// (through the gateway, exactly like a phone would):
//   log in -> go online -> accept an offer or take an order (optional) -> drive the real route to the
//   restaurant -> pick up when READY -> drive to the customer -> upload a delivery photo.
//
// Run (Node 24+ runs TypeScript directly, no build, no dependencies):
//   node scripts/courier-sim/sim.ts                       # courier@damdi.kz, full auto
//   node scripts/courier-sim/sim.ts --order <orderId>     # only this order
//   node scripts/courier-sim/sim.ts --no-claim --no-photo # just move along assigned orders
//   node scripts/courier-sim/sim.ts --no-accept           # ignore offers (they run out and move on)
// Options: --base http://localhost:8080 --email courier@damdi.kz --password demo1234
//          --speed 40 (km/h)  --interval 3 (seconds between position updates)

const args = process.argv.slice(2);
const opt = (name: string, def: string) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith("--") ? args[i + 1] : def;
};
const flag = (name: string) => args.includes(`--${name}`);

const BASE = opt("base", process.env.DAMDI_URL ?? "http://localhost:8080");
const EMAIL = opt("email", "courier@damdi.kz");
const PASSWORD = opt("password", "demo1234");
const SPEED_KMH = Number(opt("speed", "40"));
const INTERVAL_S = Number(opt("interval", "3"));
const ONLY_ORDER = opt("order", "");
const AUTO_CLAIM = !flag("no-claim");
const AUTO_ACCEPT = !flag("no-accept");
const AUTO_PICKUP = !flag("no-pickup");
const AUTO_PHOTO = !flag("no-photo");

type LngLat = [number, number];
interface Order {
  id: string; status: string; courierId: string | null;
  pickupLat: number; pickupLng: number; dropoffLat: number; dropoffLng: number; restaurantName: string;
}

let token = "";
const sleep = (s: number) => new Promise((r) => setTimeout(r, s * 1000));
const log = (msg: string) => console.log(`${new Date().toLocaleTimeString()}  ${msg}`);

async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const res = await fetch(BASE + path, {
    method: init.method ?? "GET",
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  if (!res.ok) throw new Error(`${init.method ?? "GET"} ${path} -> ${res.status} ${await res.text()}`);
  return (res.status === 204 ? undefined : await res.json()) as T;
}

/** Distance in metres between two [lng, lat] points. */
function dist(a: LngLat, b: LngLat): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.sqrt(h));
}

/** Moves `metres` along the polyline from `pos`; returns the new position and remaining path. */
function advance(path: LngLat[], metres: number): { pos: LngLat; rest: LngLat[]; heading: number } {
  let pos = path[0];
  let i = 1;
  let heading = 0;
  while (i < path.length) {
    const seg = dist(pos, path[i]);
    heading = (Math.atan2(path[i][0] - pos[0], path[i][1] - pos[1]) * 180 / Math.PI + 360) % 360;
    if (seg >= metres) {
      const t = seg === 0 ? 1 : metres / seg;
      pos = [pos[0] + (path[i][0] - pos[0]) * t, pos[1] + (path[i][1] - pos[1]) * t];
      return { pos, rest: [pos, ...path.slice(i)], heading };
    }
    metres -= seg;
    pos = path[i];
    i++;
  }
  return { pos, rest: [pos], heading };
}

async function drive(from: LngLat, to: LngLat, label: string): Promise<LngLat> {
  const route = await api<{ coordinates: LngLat[]; distanceMeters: number; durationSeconds: number; provider: string }>(
    `/api/routes?fromLat=${from[1]}&fromLng=${from[0]}&toLat=${to[1]}&toLng=${to[0]}`);
  log(`Driving to ${label}: ${(route.distanceMeters / 1000).toFixed(1)} km via ${route.provider}`);
  let path = route.coordinates.length > 1 ? route.coordinates : [from, to];
  const step = (SPEED_KMH * 1000 / 3600) * INTERVAL_S;
  let pos = path[0];
  while (path.length > 1) {
    const next = advance(path, step);
    pos = next.pos;
    path = next.rest;
    await api("/api/couriers/me/location", { method: "PUT", body: { lat: pos[1], lng: pos[0], heading: next.heading } });
    await sleep(INTERVAL_S);
  }
  log(`Arrived at ${label}`);
  return pos;
}

/** A small but valid JPEG-looking file (JPEG magic bytes + padding) for the mock verifier. */
function fakePhoto(): Blob {
  const bytes = new Uint8Array(40_000);
  bytes.set([0xff, 0xd8, 0xff, 0xe0]);
  for (let i = 4; i < bytes.length; i++) bytes[i] = (i * 31) % 251;
  return new Blob([bytes], { type: "image/jpeg" });
}

async function deliver(order: Order, start: LngLat): Promise<LngLat> {
  let pos = start;
  const pickup: LngLat = [order.pickupLng, order.pickupLat];
  const dropoff: LngLat = [order.dropoffLng, order.dropoffLat];

  if (order.status !== "PICKED_UP") {
    pos = await drive(pos, pickup, order.restaurantName);
    // wait at the restaurant until the food is ready
    for (;;) {
      order = await api<Order>(`/api/orders/${order.id}`);
      if (order.status === "READY" || order.status === "PICKED_UP") break;
      if (order.status === "CANCELLED") { log("Order was cancelled"); return pos; }
      log(`Waiting at the restaurant (status ${order.status})…`);
      await api("/api/couriers/me/location", { method: "PUT", body: { lat: pos[1], lng: pos[0] } });
      await sleep(INTERVAL_S);
    }
    if (order.status === "READY") {
      if (!AUTO_PICKUP) { log("Order is READY: mark it picked up in the app (--no-pickup)"); return pos; }
      await api(`/api/orders/${order.id}/transitions`, { method: "POST", body: { to: "PICKED_UP" } });
      log("Picked up");
    }
  }

  pos = await drive(pos, dropoff, "the customer");
  if (!AUTO_PHOTO) { log("At the door: upload the photo in the app (--no-photo)"); return pos; }
  const target = await api<{ url: string; method: string; headers: Record<string, string> }>(
    `/api/deliveries/${order.id}/photos/upload-url`, { method: "POST", body: { contentType: "image/jpeg" } });
  // local setup returns a relative URL (it goes through the gateway); the cloud an absolute one
  const url = target.url.startsWith("/") ? BASE + target.url : target.url;
  const put = await fetch(url, { method: target.method, headers: target.headers, body: fakePhoto() });
  log(`Delivery photo uploaded (${put.status}), waiting for verification…`);
  for (let i = 0; i < 20; i++) {
    const o = await api<Order>(`/api/orders/${order.id}`);
    if (o.status === "DELIVERED") { log("Order DELIVERED"); break; }
    await sleep(1);
  }
  return pos;
}

async function main() {
  const auth = await api<{ token: string; user: { fullName: string } }>("/api/auth/login",
    { method: "POST", body: { email: EMAIL, password: PASSWORD } });
  token = auth.token;
  log(`Logged in as ${auth.user.fullName}`);
  const me = await api<{ location: { lat: number; lng: number } | null }>("/api/couriers/me/availability",
    { method: "PATCH", body: { available: true } });
  let pos: LngLat = me.location ? [me.location.lng, me.location.lat] : [71.4250, 51.1500];
  log("Online");

  for (;;) {
    let mine = await api<Order[]>("/api/orders/courier?active=true");
    if (ONLY_ORDER) mine = mine.filter((o) => o.id === ONLY_ORDER);
    if (mine.length === 0 && AUTO_ACCEPT) {
      // an offer from the auto-dispatch: the order is meant for us (we are the nearest courier)
      const offers = (await api<{ offerId: string; orderId: string; restaurantName: string; secondsLeft: number }[]>(
        "/api/deliveries/offers")).filter((o) => !ONLY_ORDER || o.orderId === ONLY_ORDER);
      if (offers.length > 0) {
        try {
          await api(`/api/deliveries/offers/${offers[0].offerId}/accept`, { method: "POST" });
          log(`Accepted the offer for order ${offers[0].orderId.slice(0, 8)} from ${offers[0].restaurantName}`);
        } catch (err) {
          log(`Offer no longer open: ${String(err)}`);   // ran out or someone took the order
        }
        continue;
      }
    }
    if (mine.length === 0 && AUTO_CLAIM) {
      const open = (await api<Order[]>("/api/orders/available"))
        .filter((o) => !ONLY_ORDER || o.id === ONLY_ORDER);
      if (open.length > 0) {
        await api(`/api/deliveries/${open[0].id}/claim`, { method: "POST" });
        log(`Took order ${open[0].id.slice(0, 8)} from ${open[0].restaurantName}`);
        continue;
      }
    }
    if (mine.length === 0) {
      log("No order to deliver yet, checking again soon (Ctrl+C to stop)");
      await api("/api/couriers/me/location", { method: "PUT", body: { lat: pos[1], lng: pos[0] } });
      await sleep(5);
      continue;
    }
    pos = await deliver(mine[0], pos);
    if (ONLY_ORDER) break;
  }
}

main().catch((err) => {
  console.error(String(err));
  process.exit(1);
});

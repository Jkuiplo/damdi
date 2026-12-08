import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { LocateFixed, Minus, Plus, ShoppingBag } from "lucide-react";
import { createOrder, getMenu, reverseGeocode } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { useCart } from "../../cart/CartContext";
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader } from "../../components/ui";
import { money } from "../../lib/format";
import { runtimeConfig } from "../../lib/runtimeConfig";
import { distanceKm, type LatLng } from "../../lib/geo";
import { openLabel } from "../../lib/openingHours";
import { currentPosition, geolocationProblem } from "../../lib/geolocation";
import { LocationPicker } from "../../map/LocationPicker";
import { PickupPin } from "../../map/Pins";

/** Shown for information; the server applies its own configured fee (DELIVERY_FEE_MINOR). */
const DELIVERY_FEE_HINT = 50000;

export function CartPage() {
  const cart = useCart();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [center] = useState<LatLng>(() => {
    const [lng, lat] = runtimeConfig().mapCenter;
    return { lat, lng };
  });
  const [dropoff, setDropoff] = useState<LatLng>(center);
  const [address, setAddress] = useState("");
  const [comment, setComment] = useState("");
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  // The address is filled in from the map pin until the customer types it themselves.
  const addressTyped = useRef(false);

  // Look up the street address whenever the pin moves (shared location, tap or drag).
  useEffect(() => {
    if (addressTyped.current) return;
    let current = true;
    reverseGeocode(dropoff)
      .then((a) => { if (current && !addressTyped.current && a.label) setAddress(a.label); })
      .catch(() => { /* no address found: the customer types it */ });
    return () => { current = false; };
  }, [dropoff]);

  async function useMyLocation() {
    setLocating(true);
    setLocateError(null);
    try {
      addressTyped.current = false;
      setDropoff(await currentPosition());
    } catch (e) {
      setLocateError((e as Error).message);
    } finally {
      setLocating(false);
    }
  }

  // The cart keeps a copy of the restaurant from when the first dish was added; whether it is
  // open is read fresh (and every minute), so "Place order" is not offered for a closed one.
  const live = useQuery({
    queryKey: ["menu", cart.restaurant?.id],
    queryFn: () => getMenu(cart.restaurant!.id),
    enabled: !!cart.restaurant,
    refetchInterval: 60_000,
  });
  const closedNow = live.data && !live.data.restaurant.openNow ? openLabel(live.data.restaurant) : null;

  const { maxDeliveryKm } = runtimeConfig();
  const restaurantAt = cart.restaurant ? { lat: cart.restaurant.lat, lng: cart.restaurant.lng } : null;
  const km = restaurantAt ? distanceKm(restaurantAt, dropoff) : 0;
  const tooFar = km > maxDeliveryKm;

  const place = useMutation({
    mutationFn: () => createOrder({
      restaurantId: cart.restaurant!.id,
      items: cart.lines.map((l) => ({ menuItemId: l.item.id, quantity: l.quantity })),
      dropoffAddress: address,
      dropoffLat: dropoff.lat,
      dropoffLng: dropoff.lng,
      comment: comment || undefined,
    }),
    onSuccess: (order) => {
      cart.clear();
      queryClient.invalidateQueries({ queryKey: ["my-orders"] });
      navigate(`/orders/${order.id}`);
    },
  });

  if (cart.count === 0) {
    return (
      <EmptyState icon={<ShoppingBag />} title="Your cart is empty">
        <Link to="/restaurants" className="font-semibold text-primary-dark hover:underline">Find something tasty</Link>
      </EmptyState>
    );
  }

  return (
    <div>
      <PageHeader title="Checkout" subtitle={`From ${cart.restaurant?.name}`} />
      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card className="p-5">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-bold">Delivery address</h2>
              <Button variant="secondary" loading={locating} onClick={useMyLocation}
                title={geolocationProblem() ?? "Put the pin where you are now"}>
                <LocateFixed className="size-4" /> Use my location
              </Button>
            </div>
            {locateError && <div className="mb-3"><ErrorBox>{locateError}</ErrorBox></div>}
            <LocationPicker value={dropoff} onChange={(p) => { addressTyped.current = false; setDropoff(p); }}
              alsoShow={restaurantAt ? [restaurantAt] : []} className="mb-2 h-64">
              {restaurantAt && <PickupPin at={restaurantAt} />}
            </LocationPicker>
            <p className={`mb-4 text-xs ${tooFar ? "font-semibold text-danger" : "text-ink-muted"}`}>
              {tooFar
                ? `This point is ${km.toFixed(1)} km from ${cart.restaurant?.name}. We deliver up to ${maxDeliveryKm} km: move the pin closer.`
                : `${km.toFixed(1)} km from ${cart.restaurant?.name}. Tap the map or drag the pin to adjust.`}
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Street and building">
                <Input value={address} required placeholder="Kenesary St 40, apt 12"
                  onChange={(e) => { addressTyped.current = true; setAddress(e.target.value); }} />
              </Field>
              <Field label="Note for the courier (optional)">
                <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Ring twice" maxLength={500} />
              </Field>
            </div>
          </Card>
        </div>
        <Card className="h-fit p-5 lg:sticky lg:top-24">
          <h2 className="mb-3 font-bold">Your order</h2>
          <ul className="divide-y divide-line">
            {cart.lines.map((l) => (
              <li key={l.item.id} className="flex items-center gap-3 py-3">
                <div className="flex items-center gap-1 rounded-lg bg-primary-soft p-0.5">
                  <button className="rounded p-1 hover:bg-white" aria-label="Remove one"
                    onClick={() => cart.setQuantity(l.item.id, l.quantity - 1)}><Minus className="size-3.5" /></button>
                  <span className="w-5 text-center text-sm font-bold">{l.quantity}</span>
                  <button className="rounded p-1 hover:bg-white" aria-label="Add one"
                    onClick={() => cart.setQuantity(l.item.id, l.quantity + 1)}><Plus className="size-3.5" /></button>
                </div>
                <span className="flex-1 text-sm">{l.item.name}</span>
                <span className="text-sm font-semibold">{money(l.item.priceMinor * l.quantity)}</span>
              </li>
            ))}
          </ul>
          <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
            <div className="flex justify-between"><dt className="text-ink-muted">Items</dt><dd>{money(cart.subtotalMinor)}</dd></div>
            <div className="flex justify-between"><dt className="text-ink-muted">Delivery</dt><dd>{money(DELIVERY_FEE_HINT)}</dd></div>
            <div className="flex justify-between pt-1 text-base font-bold"><dt>Total</dt><dd>{money(cart.subtotalMinor + DELIVERY_FEE_HINT)}</dd></div>
          </dl>
          {closedNow && (
            <div role="status" className="mt-3 rounded-xl border border-accent bg-accent-soft px-4 py-3 text-sm font-semibold">
              {cart.restaurant?.name}: {closedNow}. Your cart is kept; order when it opens.
            </div>
          )}
          {place.error && <div className="mt-3"><ErrorBox>{errorMessage(place.error)}</ErrorBox></div>}
          <Button className="mt-4 w-full py-3" loading={place.isPending} disabled={!address.trim() || tooFar || !!closedNow}
            onClick={() => place.mutate()}>
            Place order
          </Button>
          <p className="mt-2 text-center text-xs text-ink-muted">Pay the courier on delivery.</p>
        </Card>
      </div>
    </div>
  );
}

import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, CreditCard, LocateFixed, Minus, Plus, ShoppingBag } from "lucide-react";
import { createOrder, getMenu, myOrders, quoteOrder, reverseGeocode } from "../../api/endpoints";
import { ApiError, errorMessage } from "../../api/client";
import type { PaymentMethod } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { useCart } from "../../cart/CartContext";
import { BottomSheet } from "../../components/BottomSheet";
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader } from "../../components/ui";
import { addressDetails, PAYMENT_METHOD_LABEL, splitStreetLabel } from "../../lib/address";
import { money } from "../../lib/format";
import { runtimeConfig } from "../../lib/runtimeConfig";
import { distanceKm, type LatLng } from "../../lib/geo";
import { openLabel } from "../../lib/openingHours";
import { currentPosition, geolocationProblem } from "../../lib/geolocation";
import { LocationPicker } from "../../map/LocationPicker";
import { PickupPin } from "../../map/Pins";

/** Same rule as the server (CreateOrderRequest.contactPhone). */
const PHONE = /^\+?[0-9 ()-]{5,29}$/;

const EMPTY_ADDRESS = { street: "", building: "", apartment: "", entrance: "", floor: "", intercom: "" };
type AddressForm = typeof EMPTY_ADDRESS;

export function CartPage() {
  const cart = useCart();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [center] = useState<LatLng>(() => {
    const [lng, lat] = runtimeConfig().mapCenter;
    return { lat, lng };
  });
  const [dropoff, setDropoff] = useState<LatLng>(center);
  const [address, setAddress] = useState<AddressForm>(EMPTY_ADDRESS);
  const [phone, setPhone] = useState(user?.phone ?? "");
  const [comment, setComment] = useState("");
  const [payment, setPayment] = useState<PaymentMethod>("CASH");
  const [reviewing, setReviewing] = useState(false);
  const [locating, setLocating] = useState(false);
  const [locateError, setLocateError] = useState<string | null>(null);
  // Street and building are filled in from the map pin until the customer types them.
  const addressTyped = useRef(false);
  // Counts typing in street/building, so a location that arrives after the customer typed does not overwrite it.
  const edits = useRef(0);
  // The last order's address is offered once, before the customer changes anything.
  const touched = useRef(false);

  const field = (key: keyof AddressForm) => ({
    value: address[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      touched.current = true;
      if (key === "street" || key === "building") { addressTyped.current = true; edits.current++; }
      const value = e.target.value;    // read now: the updater below runs later, when the input may have changed
      setAddress((a) => ({ ...a, [key]: value }));
    },
  });

  function movePin(p: LatLng) {
    touched.current = true;
    addressTyped.current = false;
    setDropoff(p);
  }

  // Same address as last time: pin, street, building, apartment... (the customer can change all of it).
  const previous = useQuery({ queryKey: ["my-orders"], queryFn: myOrders });
  useEffect(() => {
    const last = previous.data?.find((o) => o.address);
    if (!last?.address || touched.current) return;
    touched.current = true;
    addressTyped.current = true;
    const a = last.address;
    setAddress({ street: a.street, building: a.building, apartment: a.apartment ?? "", entrance: a.entrance ?? "",
      floor: a.floor ?? "", intercom: a.intercom ?? "" });
    setDropoff({ lat: last.dropoffLat, lng: last.dropoffLng });
  }, [previous.data]);

  // Look up the street address whenever the pin moves (shared location, tap or drag).
  useEffect(() => {
    if (addressTyped.current) return;
    let current = true;
    reverseGeocode(dropoff)
      .then((a) => {
        if (current && !addressTyped.current && a.label) setAddress((f) => ({ ...f, ...splitStreetLabel(a.label!) }));
      })
      .catch(() => { /* no address found: the customer types it */ });
    return () => { current = false; };
  }, [dropoff]);

  async function useMyLocation() {
    setLocating(true);
    setLocateError(null);
    try {
      const before = edits.current;
      const at = await currentPosition();
      if (edits.current === before) movePin(at);
      else { touched.current = true; setDropoff(at); }    // typed meanwhile: move the pin, keep the text
    } catch (e) {
      setLocateError((e as Error).message);
    } finally {
      setLocating(false);
    }
  }

  // The cart keeps a copy of the restaurant from when the first dish was added; whether it is
  // open is read fresh (and every minute), so "Continue" is not offered for a closed one.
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

  // The server prices the cart exactly as it will price the order: its prices, its delivery fee.
  const priced = {
    restaurantId: cart.restaurant?.id ?? "",
    items: cart.lines.map((l) => ({ menuItemId: l.item.id, quantity: l.quantity })),
    dropoffLat: dropoff.lat,
    dropoffLng: dropoff.lng,
  };
  const quote = useQuery({
    queryKey: ["quote", priced.restaurantId, priced.items, dropoff.lat.toFixed(5), dropoff.lng.toFixed(5)],
    queryFn: () => quoteOrder(priced),
    enabled: cart.count > 0 && !tooFar,
    placeholderData: keepPreviousData,
    retry: false,
  });

  const place = useMutation({
    mutationFn: () => createOrder({
      ...priced,
      address: {
        street: address.street.trim(), building: address.building.trim(),
        apartment: address.apartment || null, entrance: address.entrance || null,
        floor: address.floor || null, intercom: address.intercom || null,
      },
      contactPhone: phone.trim(),
      paymentMethod: payment,
      comment: comment || undefined,
      expectedTotalMinor: quote.data!.totalMinor,
    }),
    onSuccess: (order) => {
      cart.clear();
      queryClient.invalidateQueries({ queryKey: ["my-orders"] });
      navigate(`/orders/${order.id}`);
    },
    // 409: a price changed or a dish sold out meanwhile. Show the new numbers before trying again.
    onError: (e) => { if (e instanceof ApiError && e.status === 409) quote.refetch(); },
  });

  if (cart.count === 0) {
    return (
      <EmptyState icon={<ShoppingBag />} title="Your cart is empty">
        <Link to="/restaurants" className="font-semibold text-primary-dark hover:underline">Find something tasty</Link>
      </EmptyState>
    );
  }

  const phoneOk = PHONE.test(phone.trim());
  const ready = !!address.street.trim() && !!address.building.trim() && phoneOk && !tooFar && !closedNow
    && !!quote.data && !quote.isFetching && !quote.error;
  const oneLine = `${address.street.trim()} ${address.building.trim()}`;
  const details = addressDetails({ ...address, apartment: address.apartment || null, entrance: address.entrance || null,
    floor: address.floor || null, intercom: address.intercom || null });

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
            <LocationPicker value={dropoff} onChange={movePin}
              alsoShow={restaurantAt ? [restaurantAt] : []} className="mb-2 h-64">
              {restaurantAt && <PickupPin at={restaurantAt} />}
            </LocationPicker>
            <p className={`mb-4 text-xs ${tooFar ? "font-semibold text-danger" : "text-ink-muted"}`}>
              {tooFar
                ? `This point is ${km.toFixed(1)} km from ${cart.restaurant?.name}. We deliver up to ${maxDeliveryKm} km: move the pin closer.`
                : `${km.toFixed(1)} km from ${cart.restaurant?.name}. Tap the map or drag the pin to adjust.`}
            </p>
            <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
              <Field label="Street"><Input {...field("street")} required maxLength={120} placeholder="Kenesary St" /></Field>
              <Field label="Building"><Input {...field("building")} required maxLength={20} placeholder="40" /></Field>
            </div>
            <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
              <Field label="Apartment"><Input {...field("apartment")} maxLength={10} /></Field>
              <Field label="Entrance"><Input {...field("entrance")} maxLength={10} /></Field>
              <Field label="Floor"><Input {...field("floor")} maxLength={10} /></Field>
              <Field label="Intercom"><Input {...field("intercom")} maxLength={20} /></Field>
            </div>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <Field label="Phone" hint={phone && !phoneOk ? "Digits, spaces, +, ( ) and - only" : "The courier calls this number if needed"}>
                <Input type="tel" value={phone} required maxLength={30} placeholder="+7 701 000 00 00" autoComplete="tel"
                  onChange={(e) => setPhone(e.target.value)} />
              </Field>
              <Field label="Note for the courier (optional)">
                <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder="Ring twice" maxLength={500} />
              </Field>
            </div>
          </Card>

          <Card className="p-5">
            <fieldset>
              <legend className="mb-3 font-bold">Payment</legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {(["CASH", "CARD"] as const).map((m) => (
                  <label key={m} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${payment === m ? "border-primary bg-primary-soft" : "border-line"}`}>
                    <input type="radio" name="payment" value={m} checked={payment === m} onChange={() => setPayment(m)}
                      className="mt-1 accent-[var(--color-primary)]" />
                    <span>
                      <span className="flex items-center gap-1.5 font-semibold">
                        {m === "CASH" ? <Banknote className="size-4" /> : <CreditCard className="size-4" />} {PAYMENT_METHOD_LABEL[m]}
                      </span>
                      <span className="block text-xs text-ink-muted">
                        {m === "CASH" ? "Pay when the food arrives." : "Demo only: no card is asked for or charged."}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            </fieldset>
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
          <Totals quote={quote.data} />
          {closedNow && (
            <div role="status" className="mt-3 rounded-xl border border-accent bg-accent-soft px-4 py-3 text-sm font-semibold">
              {cart.restaurant?.name}: {closedNow}. Your cart is kept; order when it opens.
            </div>
          )}
          {quote.error && !closedNow && <div className="mt-3"><ErrorBox>{errorMessage(quote.error)}</ErrorBox></div>}
          <Button className="mt-4 w-full py-3" disabled={!ready} onClick={() => { place.reset(); setReviewing(true); }}>
            Continue
          </Button>
        </Card>
      </div>

      {reviewing && quote.data && (
        <BottomSheet title="Confirm your order" onClose={() => setReviewing(false)}>
          <div className="space-y-4 p-5 text-sm">
            {/* the sheet's own title is for screen readers only; this is the visible one */}
            <p aria-hidden className="pr-10 text-lg font-bold">Confirm your order</p>
            <section>
              <h3 className="font-semibold">Deliver to</h3>
              <p>{oneLine}</p>
              {details && <p className="text-ink-muted">{details}</p>}
              <p className="text-ink-muted">{phone.trim()}</p>
              {comment && <p className="text-ink-muted">Note: {comment}</p>}
            </section>
            <section>
              <h3 className="font-semibold">Payment</h3>
              <p>{PAYMENT_METHOD_LABEL[payment]}</p>
            </section>
            <section>
              <h3 className="font-semibold">{cart.restaurant?.name}</h3>
              <ul>{cart.lines.map((l) => <li key={l.item.id}>{l.quantity}× {l.item.name}</li>)}</ul>
              <Totals quote={quote.data} />
            </section>
            {place.error && <ErrorBox>{errorMessage(place.error)}</ErrorBox>}
            <Button className="w-full py-3" loading={place.isPending} disabled={!ready}
              onClick={() => place.mutate()}>
              Confirm order · {money(quote.data.totalMinor)}
            </Button>
          </div>
        </BottomSheet>
      )}
    </div>
  );
}

function Totals({ quote }: { quote: { itemsTotalMinor: number; deliveryFeeMinor: number; totalMinor: number } | undefined }) {
  return (
    <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
      <div className="flex justify-between"><dt className="text-ink-muted">Items</dt><dd>{quote ? money(quote.itemsTotalMinor) : "…"}</dd></div>
      <div className="flex justify-between"><dt className="text-ink-muted">Delivery</dt><dd>{quote ? money(quote.deliveryFeeMinor) : "…"}</dd></div>
      <div className="flex justify-between pt-1 text-base font-bold"><dt>Total</dt><dd>{quote ? money(quote.totalMinor) : "…"}</dd></div>
    </dl>
  );
}

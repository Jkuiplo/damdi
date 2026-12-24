import { newRequestId } from "../../lib/requestId";
import { decimal, tr } from "../../i18n";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Clock, CreditCard, LocateFixed, Minus, Plus, ShoppingBag } from "lucide-react";
import { createOrder, getMenu, myOrders, quoteOrder, reverseGeocode } from "../../api/endpoints";
import { ApiError, errorMessage } from "../../api/client";
import type { PaymentMethod } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { useCart } from "../../cart/CartContext";
import { Overlay } from "../../components/Overlay";
import { Picture } from "../../components/Picture";
import { Button, Card, CardTitle, EmptyState, ErrorBox, Field, Input, Notice, PageHeader } from "../../components/ui";
import { addressDetails, PAYMENT_METHOD_LABEL, splitStreetLabel, withoutPrevious } from "../../lib/address";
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

/** Moving the pin less than this is a correction of the same house, not a new address. */
const SAME_PLACE_KM = 0.03;

export function CartPage() {
  const cart = useCart();
  const { user } = useAuth();
  const checkoutKey = `damdi.checkout.${user?.id}`;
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

  // Set while the form shows the last order's address: what was filled in and where its pin was.
  const [prefilled, setPrefilled] = useState<{ address: AddressForm; at: LatLng } | null>(null);

  const field = (key: keyof AddressForm) => ({
    value: address[key],
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => {
      touched.current = true;
      if (key === "street" || key === "building") { addressTyped.current = true; edits.current++; }
      const value = e.target.value;    // read now: the updater below runs later, when the input may have changed
      setAddress((a) => ({ ...a, [key]: value }));
    },
  });

  const pinRevision = useRef(0);
  /** keepText: the customer typed while we were locating, so the text is newer than the pin. */
  function movePin(p: LatLng, keepText = false) {
    pinRevision.current++;
    touched.current = true;
    setDropoff(p);
    if (prefilled) {
      if (distanceKm(prefilled.at, p) < SAME_PLACE_KM) return;
      setAddress((a) => withoutPrevious(a, prefilled.address));
      setPrefilled(null);
    } else if (!addressTyped.current) {
      setAddress((a) => ({ ...a, street: "", building: "" }));   // belongs to the old point
    }
    if (!keepText) addressTyped.current = false;
  }

  // Locating takes seconds: use the function of the newest render, not of the click.
  const movePinRef = useRef(movePin);
  movePinRef.current = movePin;

  // Same address as last time: pin, street, building, apartment... (the customer can change all of it).
  const previous = useQuery({ queryKey: ["my-orders"], queryFn: myOrders });
  useEffect(() => {
    const last = previous.data?.find((o) => o.address);
    if (!last?.address || touched.current) return;
    touched.current = true;
    addressTyped.current = true;
    const a = last.address;
    const filled = { street: a.street, building: a.building, apartment: a.apartment ?? "", entrance: a.entrance ?? "",
      floor: a.floor ?? "", intercom: a.intercom ?? "" };
    const at = { lat: last.dropoffLat, lng: last.dropoffLng };
    setAddress(filled);
    setDropoff(at);
    setPrefilled({ address: filled, at });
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
    const revision = pinRevision.current;
    setLocating(true);
    setLocateError(null);
    try {
      const before = edits.current;
      const at = await currentPosition();
      if (revision !== pinRevision.current) return;
      movePinRef.current(at, edits.current !== before);
    } catch (e) {
      if (revision === pinRevision.current) setLocateError((e as Error).message);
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
    refetchInterval: reviewing ? false : 15_000,
    refetchOnWindowFocus: !reviewing,
  });
  useEffect(() => { if (live.data) cart.syncMenu(live.data); }, [live.data, cart.syncMenu]);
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
    queryKey: ["quote", priced.restaurantId, priced.items, cart.subtotalMinor, dropoff.lat.toFixed(5), dropoff.lng.toFixed(5)],
    queryFn: () => quoteOrder(priced),
    enabled: cart.count > 0 && !tooFar,
    placeholderData: keepPreviousData,
    refetchOnWindowFocus: !reviewing,
    retry: false,
  });

  const place = useMutation({
    mutationFn: () => {
      const id = sessionStorage.getItem(checkoutKey) ?? newRequestId();
      sessionStorage.setItem(checkoutKey, id);
      return createOrder({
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
      }, id);
    },
    onSuccess: (order) => {
      sessionStorage.removeItem(checkoutKey);
      cart.clear();
      queryClient.invalidateQueries({ queryKey: ["my-orders"] });
      navigate(`/orders/${order.id}`);
    },
    // 409: a price changed or a dish sold out meanwhile. Show the new numbers before trying again.
    onError: (error) => {
      if (error instanceof ApiError && error.status >= 400 && error.status < 500) {
        sessionStorage.removeItem(checkoutKey);
        if (error.status === 409) { live.refetch(); quote.refetch(); }
      }
    },
  });

  if (cart.count === 0) {
    return (
      <EmptyState icon={<ShoppingBag />} title={tr("Your cart is empty")}>
        <Link to="/restaurants" className="link">{tr("Find something tasty")}</Link>
      </EmptyState>
    );
  }

  // The courier drives to the pin, so a new street with the old pin would go to the old house.
  const pinLeftBehind = !!prefilled && (address.street.trim() !== prefilled.address.street
    || address.building.trim() !== prefilled.address.building);
  const phoneOk = PHONE.test(phone.trim());
  const ready = !!address.street.trim() && !!address.building.trim() && phoneOk && !tooFar && !closedNow
    && cart.lines.every(line => line.item.available) && !!quote.data && !quote.isFetching && !quote.error;
  const oneLine = `${address.street.trim()} ${address.building.trim()}`;
  const details = addressDetails({ ...address, apartment: address.apartment || null, entrance: address.entrance || null,
    floor: address.floor || null, intercom: address.intercom || null });

  return (
    <div>
      <PageHeader title={tr("Checkout")} subtitle={tr("From {{v0}}", { v0: cart.restaurant?.name })} />
      {/* phones: the dishes first, then address and payment, then the total and the button */}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_380px] lg:grid-rows-[auto_1fr] lg:gap-x-12">
        <div className="order-2 space-y-6 lg:order-1 lg:row-span-2">
          <Card className="card-pad">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
              <CardTitle>{tr("Delivery address")}</CardTitle>
              <Button variant="secondary" size="sm" loading={locating} onClick={useMyLocation}
                title={geolocationProblem() ?? tr("Put the pin where you are now")}>
                <LocateFixed className="size-4" aria-hidden /> {tr("Use my location")}
              </Button>
            </div>
            {locateError && <div className="mb-4"><ErrorBox>{locateError}</ErrorBox></div>}
            <LocationPicker value={dropoff} onChange={(p) => movePin(p)}
              alsoShow={restaurantAt ? [restaurantAt] : []} className="mb-2 h-64 md:h-80">
              {restaurantAt && <PickupPin at={restaurantAt} />}
            </LocationPicker>
            <p className={`mb-6 text-[13px] ${tooFar ? "font-semibold text-danger" : "text-muted"}`}>
              {tooFar
                ? tr("This point is {{v0}} km from {{v1}}. We deliver up to {{v2}} km: move the pin closer.", { v0: decimal(km), v1: cart.restaurant?.name, v2: maxDeliveryKm })
                : tr("{{v0}} km from {{v1}}. Tap the map or drag the pin to adjust.", { v0: decimal(km), v1: cart.restaurant?.name })}
            </p>
            <div className="grid grid-cols-[1fr_6rem] gap-3">
              <Field label={tr("Street")}><Input {...field("street")} required maxLength={120} placeholder={tr("Kenesary St")} /></Field>
              <Field label={tr("Building")}><Input {...field("building")} required maxLength={20} placeholder="40" /></Field>
            </div>
            {pinLeftBehind && (
              <p role="status" className="mt-2 text-[13px] font-semibold text-danger">
                {tr("The pin is still at your previous address. Move it on the map to the new one.")}
              </p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Field label={tr("Apartment")}><Input {...field("apartment")} maxLength={10} /></Field>
              <Field label={tr("Entrance")}><Input {...field("entrance")} maxLength={10} /></Field>
              <Field label={tr("Floor")}><Input {...field("floor")} maxLength={10} /></Field>
              <Field label={tr("Intercom")}><Input {...field("intercom")} maxLength={20} /></Field>
            </div>
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              <Field label={tr("Phone")} error={phone && !phoneOk ? tr("Digits, spaces, +, ( ) and - only") : undefined}
                hint={tr("The courier calls this number if needed")}>
                <Input type="tel" value={phone} required maxLength={30} placeholder="+7 701 000 00 00" autoComplete="tel"
                  onChange={(e) => setPhone(e.target.value)} />
              </Field>
              <Field label={tr("Note for the courier (optional)")}>
                <Input value={comment} onChange={(e) => setComment(e.target.value)} placeholder={tr("Ring twice")} maxLength={500} />
              </Field>
            </div>
          </Card>

          <Card className="card-pad">
            <fieldset>
              <legend className="h3 float-left mb-1 w-full">{tr("Payment")}</legend>
              {(["CASH", "CARD"] as const).map((m) => (
                <label key={m} className="clear-left flex min-h-14 items-center gap-3 border-b border-line-soft py-2.5">
                  {m === "CASH" ? <Banknote className="size-5 text-muted" aria-hidden /> : <CreditCard className="size-5 text-muted" aria-hidden />}
                  <span className="min-w-0 flex-1">
                    <span className="block text-base">{PAYMENT_METHOD_LABEL[m]}</span>
                    <span className="block text-sm text-muted">
                      {m === "CASH" ? tr("Pay when the food arrives.") : tr("Demo only: no card is asked for or charged.")}
                    </span>
                  </span>
                  <input type="radio" name="payment" value={m} checked={payment === m} onChange={() => setPayment(m)} className="size-5.5!" />
                </label>
              ))}
            </fieldset>
          </Card>
        </div>

        <Card className="card-pad order-1 lg:order-2">
          <CardTitle className="mb-2">{tr("Your order")}</CardTitle>
          <ul className="divide-y divide-line-soft">
            {cart.lines.map((l) => (
              <li key={l.item.id} className="flex items-center gap-3 py-3">
                <div className="stepper order-3 shrink-0">
                  <button type="button" aria-label={tr("Remove one")}
                    onClick={() => cart.setQuantity(l.item.id, l.quantity - 1)}><Minus className="size-4" aria-hidden /></button>
                  <span className="stepper-value">{l.quantity}</span>
                  <button type="button" aria-label={tr("Add one")}
                    onClick={() => cart.setQuantity(l.item.id, l.quantity + 1)}><Plus className="size-4" aria-hidden /></button>
                </div>
                {l.item.imageUrl && <Picture src={l.item.imageUrl} text={l.item.name} kind="dish" className="size-13 shrink-0 rounded-[10px]" />}
                <span className="min-w-0 flex-1 text-[15px] leading-snug">{l.item.name}
                  <span className="num mt-0.5 block font-semibold">{money(l.item.priceMinor * l.quantity)}</span>
                  {!l.item.available && <strong className="block text-danger">{tr("Unavailable · remove to continue")}</strong>}
                  {l.previousPrice != null && <small className="block text-muted">{tr("Price updated from")} {money(l.previousPrice)} {tr("to")} {money(l.item.priceMinor)}</small>}
                </span>
              </li>
            ))}
          </ul>
        </Card>

        <Card className="order-3 pt-1">
          <Totals quote={quote.data} />
          {closedNow && (
            <Notice role="status" icon={<Clock />} className="mt-4 font-semibold">
              {cart.restaurant?.name}: {closedNow}{tr(". Your cart is kept; order when it opens.")}
            </Notice>
          )}
          {quote.error && !closedNow && <div className="mt-4"><ErrorBox>{errorMessage(quote.error)}</ErrorBox></div>}
          <Button size="lg" className="mt-6 w-full" disabled={!ready} onClick={() => { place.reset(); setReviewing(true); }}>
            {tr("Continue")}
          </Button>
        </Card>
      </div>

      {reviewing && quote.data && (
        <Overlay title={tr("Confirm your order")} onClose={() => setReviewing(false)} busy={place.isPending}
          footer={
            <div className="space-y-3">
              {place.error && <ErrorBox>{errorMessage(place.error)}</ErrorBox>}
              <Button size="lg" className="w-full" loading={place.isPending} disabled={!ready}
                onClick={() => place.mutate()}>
                {tr("Confirm order ·")} <span className="num">{money(quote.data.totalMinor)}</span>
              </Button>
            </div>
          }>
          <div className="space-y-6 px-4 pb-6 text-[15px] sm:px-6">
            <section>
              <h3 className="eyebrow mb-1">{tr("Deliver to")}</h3>
              <p className="font-semibold">{oneLine}</p>
              {details && <p className="text-muted">{details}</p>}
              <p className="num text-muted">{phone.trim()}</p>
              {comment && <p className="text-muted">{tr("Note:")} {comment}</p>}
            </section>
            <section>
              <h3 className="eyebrow mb-1">{tr("Payment")}</h3>
              <p>{PAYMENT_METHOD_LABEL[payment]}</p>
            </section>
            <section>
              <h3 className="eyebrow mb-1">{cart.restaurant?.name}</h3>
              <ul className="space-y-1">{cart.lines.map((l) => <li key={l.item.id}><span className="num">{l.quantity}×</span> {l.item.name}</li>)}</ul>
              <Totals quote={quote.data} />
            </section>
          </div>
        </Overlay>
      )}
    </div>
  );
}

function Totals({ quote }: { quote: { itemsTotalMinor: number; deliveryFeeMinor: number; totalMinor: number } | undefined }) {
  return (
    <dl className="num mt-3 space-y-2 text-[15px]">
      <div className="flex justify-between"><dt className="text-muted">{tr("Items")}</dt><dd>{quote ? money(quote.itemsTotalMinor) : "…"}</dd></div>
      <div className="flex justify-between"><dt className="text-muted">{tr("Delivery")}</dt><dd>{quote ? money(quote.deliveryFeeMinor) : "…"}</dd></div>
      <div className="flex justify-between pt-1 text-lg font-bold"><dt>{tr("Total")}</dt><dd>{quote ? money(quote.totalMinor) : "…"}</dd></div>
    </dl>
  );
}

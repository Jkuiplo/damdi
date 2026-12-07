import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Minus, Plus, ShoppingBag } from "lucide-react";
import { createOrder } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { useCart } from "../../cart/CartContext";
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader } from "../../components/ui";
import { money } from "../../lib/format";
import { runtimeConfig } from "../../lib/runtimeConfig";
import type { LatLng } from "../../lib/geo";
import { LocationPicker } from "../../map/LocationPicker";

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
            <h2 className="mb-3 font-bold">Delivery address</h2>
            <LocationPicker value={dropoff} onChange={setDropoff} className="mb-4 h-64" />
            <p className="mb-4 text-xs text-ink-muted">Tap the map to set the drop-off point.</p>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Street and building">
                <Input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Abay Ave 10, apt 12" required />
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
          {place.error && <div className="mt-3"><ErrorBox>{errorMessage(place.error)}</ErrorBox></div>}
          <Button className="mt-4 w-full py-3" loading={place.isPending} disabled={!address.trim()}
            onClick={() => place.mutate()}>
            Place order
          </Button>
          <p className="mt-2 text-center text-xs text-ink-muted">Pay the courier on delivery.</p>
        </Card>
      </div>
    </div>
  );
}

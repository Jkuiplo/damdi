import { Link, useParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock, MapPin, Minus, Phone, Plus } from "lucide-react";
import { getMenu } from "../../api/endpoints";
import { useCart } from "../../cart/CartContext";
import { Picture } from "../../components/Picture";
import { Button, Card, ErrorBox, Spinner } from "../../components/ui";
import { money } from "../../lib/format";
import { hoursSummary, openLabel, weekRows } from "../../lib/openingHours";

export function MenuPage() {
  const { id = "" } = useParams();
  const { data, isLoading, error } = useQuery({ queryKey: ["menu", id], queryFn: () => getMenu(id) });
  const cart = useCart();

  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorBox>Restaurant not found.</ErrorBox>;
  const { restaurant, categories } = data;
  const qty = (itemId: string) => (cart.restaurant?.id === restaurant.id
    ? cart.lines.find((l) => l.item.id === itemId)?.quantity ?? 0 : 0);
  const otherCart = cart.restaurant && cart.restaurant.id !== restaurant.id && cart.count > 0;
  const closed = !restaurant.openNow;   // browsing is fine; adding to the cart is not
  const summary = hoursSummary(restaurant.openingHours);

  return (
    <div className="pb-24">
      <Link to="/restaurants" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" /> All restaurants
      </Link>
      <Card className="mb-6 overflow-hidden">
        <Picture src={restaurant.imageUrl} text={restaurant.name} className="h-28 w-full text-4xl sm:h-44" />
        <div className="p-5">
          <h1 className="text-2xl font-bold">{restaurant.name}</h1>
          <p className="mt-1 text-sm text-ink-muted">{restaurant.description}</p>
          <p className="mt-2 flex items-center gap-1 text-sm text-ink-muted"><MapPin className="size-4" /> {restaurant.address}</p>
          {restaurant.phone && (
            <p className="mt-1 flex items-center gap-1 text-sm text-ink-muted"><Phone className="size-4" /> {restaurant.phone}</p>
          )}
          <div className="mt-1 flex items-start gap-1 text-sm text-ink-muted">
            <Clock className="mt-0.5 size-4 shrink-0" />
            {summary ?? (
              <details>
                <summary className="cursor-pointer">Opening hours</summary>
                <ul className="mt-1">{weekRows(restaurant.openingHours).map((r) => <li key={r.day}>{r.day} {r.text}</li>)}</ul>
              </details>
            )}
          </div>
        </div>
      </Card>
      {closed && (
        <div role="status" className="mb-4 rounded-xl border border-accent bg-accent-soft px-4 py-3 text-sm font-semibold">
          {openLabel(restaurant)}. You can look at the menu, but ordering is possible only while it is open.
        </div>
      )}
      {otherCart && (
        <div className="mb-4 rounded-xl bg-accent-soft px-4 py-3 text-sm">
          Your cart has items from <b>{cart.restaurant!.name}</b>. Adding from here starts a new cart.
        </div>
      )}
      <nav className="sticky top-16 z-10 -mx-4 mb-4 flex gap-2 overflow-x-auto bg-bg/95 px-4 py-2 backdrop-blur">
        {categories.map((c) => (
          <a key={c.id} href={`#cat-${c.id}`} className="shrink-0 rounded-full bg-white px-3 py-1.5 text-sm font-medium border border-line">
            {c.name}
          </a>
        ))}
      </nav>
      {categories.map((c) => (
        <section key={c.id} id={`cat-${c.id}`} className="mb-8 scroll-mt-32">
          <h2 className="mb-3 text-lg font-bold">{c.name}</h2>
          <div className="grid gap-3 md:grid-cols-2">
            {c.items.map((item) => (
              <Card key={item.id} className={`flex gap-4 p-4 ${item.available ? "" : "opacity-60"}`}>
                <div className="min-w-0 flex-1">
                  <h3 className="font-semibold">{item.name}</h3>
                  <p className="mt-0.5 line-clamp-2 text-sm text-ink-muted">{item.description}</p>
                  <p className="mt-2 font-bold">{money(item.priceMinor)}</p>
                </div>
                <div className="flex flex-col items-end justify-between gap-2">
                  <Picture src={item.imageUrl} text={item.name} className="size-20 rounded-xl text-lg" />
                  {!item.available ? (
                    <span className="text-xs font-semibold text-ink-muted">Sold out</span>
                  ) : closed ? (
                    <span className="text-xs font-semibold text-ink-muted">Closed</span>
                  ) : qty(item.id) === 0 ? (
                    <Button className="px-3 py-1.5" onClick={() => cart.add(restaurant, item)} aria-label={`Add ${item.name}`}>
                      <Plus className="size-4" /> Add
                    </Button>
                  ) : (
                    <div className="flex items-center gap-2 rounded-xl bg-primary-soft p-1">
                      <button className="rounded-lg p-1 hover:bg-white" aria-label="Remove one"
                        onClick={() => cart.setQuantity(item.id, qty(item.id) - 1)}><Minus className="size-4" /></button>
                      <span className="w-5 text-center text-sm font-bold">{qty(item.id)}</span>
                      <button className="rounded-lg p-1 hover:bg-white" aria-label="Add one"
                        onClick={() => cart.add(restaurant, item)}><Plus className="size-4" /></button>
                    </div>
                  )}
                </div>
              </Card>
            ))}
          </div>
        </section>
      ))}
      {cart.count > 0 && cart.restaurant?.id === restaurant.id && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-white/95 p-3 backdrop-blur">
          <div className="mx-auto max-w-3xl">
            <Link to="/cart" className="flex items-center justify-between rounded-xl bg-primary px-5 py-3.5 font-semibold text-ink shadow-lg">
              <span>{cart.count} item{cart.count > 1 ? "s" : ""} · View cart</span>
              <span>{money(cart.subtotalMinor)}</span>
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}

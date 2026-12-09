import { useCallback } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock, MapPin, Phone } from "lucide-react";
import { getMenu } from "../../api/endpoints";
import { useCart } from "../../cart/CartContext";
import { Picture } from "../../components/Picture";
import { Card, ErrorBox, Spinner } from "../../components/ui";
import { DishCard, DishSheet } from "./Dishes";
import { money } from "../../lib/format";
import { hoursSummary, openLabel, weekRows } from "../../lib/openingHours";

export function MenuPage() {
  const { id = "" } = useParams();
  const { data, isLoading, error } = useQuery({ queryKey: ["menu", id], queryFn: () => getMenu(id) });
  const cart = useCart();
  // The open dish is in the URL (?dish=<id>): the phone's back button closes the sheet, and a dish can be linked.
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const openDish = (dishId: string) => setParams({ dish: dishId }, { state: { sheet: true } });
  const closeDish = useCallback(() => {
    if (location.state?.sheet) navigate(-1);            // opened here: going back closes it
    else setParams({}, { replace: true });               // opened from a link: just drop the parameter
  }, [location.state, navigate, setParams]);

  if (isLoading) return <Spinner />;
  if (error || !data) return <ErrorBox>Restaurant not found.</ErrorBox>;
  const { restaurant, categories } = data;
  const openItem = categories.flatMap((c) => c.items).find((i) => i.id === params.get("dish"));
  const otherCart = cart.restaurant && cart.restaurant.id !== restaurant.id && cart.count > 0;
  const closed = !restaurant.openNow;   // browsing is fine; adding to the cart is not
  const summary = hoursSummary(restaurant.openingHours);

  return (
    <div className="pb-24">
      <Link to="/restaurants" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" /> All restaurants
      </Link>
      <Card className="mb-6 overflow-hidden">
        <Picture src={restaurant.imageUrl} text={restaurant.name} className="h-30 w-full text-4xl sm:h-47" />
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
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {c.items.map((item) => (
              <DishCard key={item.id} restaurant={restaurant} item={item} onOpen={() => openDish(item.id)} />
            ))}
          </div>
        </section>
      ))}
      {openItem && <DishSheet restaurant={restaurant} item={openItem} onClose={closeDish} />}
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

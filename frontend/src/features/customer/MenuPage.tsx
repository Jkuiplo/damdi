import { cuisineLabel } from "../../lib/cuisine";
import { tr } from "../../i18n";
import { useCallback, useEffect } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock, MapPin, Phone, ShoppingBag } from "lucide-react";
import { getMenu } from "../../api/endpoints";
import { useCart } from "../../cart/CartContext";
import { Picture } from "../../components/Picture";
import { Card, ErrorBox, Notice, Spinner } from "../../components/ui";
import { DISH_GRID, DishCard, DishSheet } from "./Dishes";
import { money } from "../../lib/format";
import { hoursSummary, openLabel, weekRows } from "../../lib/openingHours";

export function MenuPage() {
  const { id = "" } = useParams();
  const { data, isLoading, error } = useQuery({ queryKey: ["menu", id], queryFn: () => getMenu(id), refetchInterval: 15_000 });
  const cart = useCart();
  useEffect(() => { if (data) cart.syncMenu(data); }, [data, cart.syncMenu]);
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
  if (error || !data) return <ErrorBox>{tr("Restaurant not found.")}</ErrorBox>;
  const { restaurant, categories } = data;
  const openItem = categories.flatMap((c) => c.items).find((i) => i.id === params.get("dish"));
  const otherCart = cart.restaurant && cart.restaurant.id !== restaurant.id && cart.count > 0;
  const closed = !restaurant.openNow;   // browsing is fine; adding to the cart is not
  const summary = hoursSummary(restaurant.openingHours);

  return (
    <div>
      <Link to="/restaurants" className="link-quiet -mt-4 mb-4">
        <ArrowLeft className="size-4" aria-hidden /> {tr("All restaurants")}
      </Link>
      <Card className="mb-8 grid gap-2 p-2 md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)] md:gap-6">
        <Picture src={restaurant.imageUrl} text={restaurant.name}
          className={`h-47 w-full rounded-[var(--radius-media)] text-5xl md:h-72 ${closed ? "opacity-55 grayscale" : ""}`} />
        <div className="flex flex-col justify-center px-2 pb-4 pt-2 md:py-6 md:pr-6">
          <p className="eyebrow mb-2">{cuisineLabel(restaurant.cuisine)}</p>
          <h1 className="h1">{restaurant.name}</h1>
          {restaurant.description && <p className="mt-3 text-[15px] text-muted">{restaurant.description}</p>}
          <ul className="mt-6 space-y-2 text-sm text-muted">
            <li className="flex items-start gap-2"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden /> {restaurant.address}</li>
            {restaurant.phone && (
              <li className="flex items-start gap-2"><Phone className="mt-0.5 size-4 shrink-0" aria-hidden /> <span className="num">{restaurant.phone}</span></li>
            )}
            <li className="flex items-start gap-2">
              <Clock className="mt-0.5 size-4 shrink-0" aria-hidden />
              {summary ?? (
                <details className="group/hours">
                  <summary className="cursor-pointer rounded-md font-medium text-ink underline-offset-4 hover:underline">{tr("Opening hours")}</summary>
                  <ul className="num mt-2 space-y-1">{weekRows(restaurant.openingHours).map((r) => <li key={r.day}>{r.day} {r.text}</li>)}</ul>
                </details>
              )}
            </li>
          </ul>
        </div>
      </Card>
      {closed && (
        <Notice role="status" tone="ink" icon={<Clock />} className="mb-4 font-semibold">
          {openLabel(restaurant)}{tr(". You can look at the menu, but ordering is possible only while it is open.")}
        </Notice>
      )}
      {otherCart && (
        <Notice icon={<ShoppingBag />} className="mb-4">
          {tr("Your cart has items from")} <b>{cart.restaurant!.name}</b>{tr(". Adding from here starts a new cart.")}
        </Notice>
      )}
      <nav aria-label={tr("Menu categories")}
        className="glass-bar sticky top-[var(--header-h,64px)] z-20 -mx-4 mb-8 flex gap-2 overflow-x-auto border-b-0 px-4 py-3 [scrollbar-width:none] md:-mx-8 md:px-8">
        {categories.map((c) => (
          <a key={c.id} href={`#cat-${c.id}`} className="chip">{c.name}</a>
        ))}
      </nav>
      {categories.map((c) => (
        <section key={c.id} id={`cat-${c.id}`} className="mb-12 scroll-mt-[calc(var(--header-h,64px)+80px)]">
          <h2 className="h2 mb-4">{c.name}</h2>
          <div className={DISH_GRID}>
            {c.items.map((item, i) => (
              <DishCard key={item.id} restaurant={restaurant} item={item} category={c.name} index={i} onOpen={() => openDish(item.id)} />
            ))}
          </div>
        </section>
      ))}
      {openItem && (
        <DishSheet restaurant={restaurant} item={openItem} onClose={closeDish}
          category={categories.find((c) => c.id === openItem.categoryId)?.name} />
      )}
      {cart.count > 0 && cart.restaurant?.id === restaurant.id && (
        <div className="slide-up fixed bottom-4 left-4 right-[88px] z-20 pb-[env(safe-area-inset-bottom)] md:left-1/2 md:right-auto md:w-[460px] md:-translate-x-1/2">
          <Link to="/cart" className="btn btn-primary btn-lg w-full justify-between px-4 shadow-[var(--shadow-hover)] max-sm:text-[15px] sm:px-6">
            <span className="min-w-0 truncate">{cart.count === 1 ? tr("1 item") : tr("{{v0}} items", { v0: cart.count })} {tr("· View cart")}</span>
            <span className="num">{money(cart.subtotalMinor)}</span>
          </Link>
        </div>
      )}
    </div>
  );
}

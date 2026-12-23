import { cuisineLabel } from "../../lib/cuisine";
import { tr } from "../../i18n";
import { useCallback, useEffect } from "react";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock, ShoppingBag } from "lucide-react";
import { getMenu } from "../../api/endpoints";
import { useCart } from "../../cart/CartContext";
import { Picture } from "../../components/Picture";
import { ErrorBox, Notice, Spinner } from "../../components/ui";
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
      {/* phones: a wide picture with the back button on it; wide screens: picture and text side by side */}
      <div className="relative mb-4 md:mb-8 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-10">
        <Link to="/restaurants" aria-label={tr("All restaurants")} title={tr("All restaurants")}
          className="absolute left-0 top-0 z-10 flex size-11 items-center justify-center rounded-xl bg-bg text-ink -mt-2 md:left-4 md:top-4 md:mt-0">
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <div className="-mx-4 -mt-6 md:m-0">
          <Picture src={restaurant.imageUrl} text={restaurant.name}
            className={`h-50 w-full text-5xl md:h-72 md:rounded-[var(--radius-media)] ${closed ? "opacity-55 grayscale" : ""}`} />
        </div>
        <div className="pt-5 md:pt-0">
          <h1 className="h1">{restaurant.name}</h1>
          <p className="mt-1.5 text-[15px] text-muted">{restaurant.description || cuisineLabel(restaurant.cuisine)}</p>
          {!closed && <p className="num mt-3 text-[15px] font-medium">{restaurant.avgPrepMinutes + 15}–{restaurant.avgPrepMinutes + 30} {tr("min")}</p>}
          <ul className="mt-3 space-y-1 text-[15px] text-muted">
            <li>{restaurant.address}</li>
            {restaurant.phone && <li className="num">{restaurant.phone}</li>}
            <li>
              {summary ?? (
                <details>
                  <summary className="cursor-pointer font-medium text-action">{tr("Opening hours")}</summary>
                  <ul className="num mt-2 space-y-1">{weekRows(restaurant.openingHours).map((r) => <li key={r.day}>{r.day} {r.text}</li>)}</ul>
                </details>
              )}
            </li>
          </ul>
        </div>
      </div>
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
        className="tabs sticky top-[var(--header-h,64px)] z-20 -mx-4 mb-5 bg-bg px-4 md:mx-0 md:px-0">
        {categories.map((c) => (
          <a key={c.id} href={`#cat-${c.id}`} className="chip">{c.name}</a>
        ))}
      </nav>
      {categories.map((c) => (
        <section key={c.id} id={`cat-${c.id}`} className="mb-8 scroll-mt-[calc(var(--header-h,64px)+60px)]">
          <h2 className="h2">{c.name}</h2>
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
        <>
        <div aria-hidden className="h-14 lg:hidden" />{/* room for the bar below, so it never covers the last dish */}
        <div className="slide-up fixed inset-x-0 bottom-[calc(64px+env(safe-area-inset-bottom))] z-20 border-t border-line-soft bg-bg px-4 py-3 lg:inset-x-auto lg:bottom-5 lg:left-1/2 lg:w-[460px] lg:-translate-x-1/2 lg:border-0 lg:bg-transparent lg:p-0">
          <Link to="/cart" className="btn btn-primary btn-lg w-full justify-between px-5">
            <span className="min-w-0 truncate">{cart.count === 1 ? tr("1 item") : tr("{{v0}} items", { v0: cart.count })} {tr("· View cart")}</span>
            <span className="num">{money(cart.subtotalMinor)}</span>
          </Link>
        </div>
        </>
      )}
    </div>
  );
}

import { tr } from "../../i18n";
import { Minus, Plus } from "lucide-react";
import type { MenuItem, Restaurant } from "../../api/types";
import { useCart } from "../../cart/CartContext";
import { Overlay } from "../../components/Overlay";
import { Picture } from "../../components/Picture";
import { RatingBadge } from "../../components/Stars";
import { Button } from "../../components/ui";
import { money } from "../../lib/format";

/** Rows under each other on phones, two or three columns of rows on wide screens. */
export const DISH_GRID = "grid gap-x-10 md:grid-cols-2 xl:grid-cols-3";

/** + Add, then − n + in its place; "Sold out" or "Closed" instead when it cannot be ordered. */
function QuantityControl({ restaurant, item, big = false }: { restaurant: Restaurant; item: MenuItem; big?: boolean }) {
  const cart = useCart();
  const qty = cart.restaurant?.id === restaurant.id ? cart.lines.find((l) => l.item.id === item.id)?.quantity ?? 0 : 0;
  if (!item.available) return <span className="text-sm text-muted">{tr("Sold out")}</span>;
  if (!restaurant.openNow) return <span className="text-sm text-muted">{tr("Closed")}</span>;
  if (qty === 0) {
    return big ? (
      <Button size="lg" className="w-full" onClick={() => cart.add(restaurant, item)}>
        <Plus className="size-5" aria-hidden /> {tr("Add to cart ·")} <span className="num">{money(item.priceMinor)}</span>
      </Button>
    ) : (
      <Button variant="secondary" className="w-11 px-0!" onClick={() => cart.add(restaurant, item)} aria-label={tr("Add {{v0}}", { v0: item.name })}>
        <Plus className="size-5" aria-hidden />
      </Button>
    );
  }
  return (
    <div className={`stepper ${big ? "w-full justify-between p-1" : "stepper-v"}`}>
      <button type="button" aria-label={tr("Remove one")} onClick={() => cart.setQuantity(item.id, qty - 1)}>
        <Minus className="size-4" aria-hidden />
      </button>
      <span className="stepper-value">{big ? tr("{{v0}} in cart", { v0: qty }) : qty}</span>
      <button type="button" aria-label={tr("Add one")} onClick={() => cart.add(restaurant, item)}>
        <Plus className="size-4" aria-hidden />
      </button>
    </div>
  );
}

/** One line of the menu: text on the left, then the picture (if there is one) and the add control. */
export function DishCard({ restaurant, item, category, onOpen, index = 0 }: {
  restaurant: Restaurant; item: MenuItem; category?: string; onOpen: () => void; index?: number;
}) {
  return (
    <article aria-label={item.name} style={{ "--i": index } as React.CSSProperties}
      className="enter flex items-center gap-4 border-b border-line-soft py-4">
      {/* text and picture open the details; the add control stays a separate button */}
      <button type="button" onClick={onOpen} aria-label={tr("About {{v0}}", { v0: item.name })}
        className={`flex min-w-0 flex-1 items-center gap-4 rounded-lg text-left ${item.available ? "" : "opacity-55"}`}>
        <span className="min-w-0 flex-1">
          <h3 className="line-clamp-2 text-base font-medium leading-snug">{item.name}</h3>
          {item.description && <span className="mt-0.5 line-clamp-2 text-sm leading-snug text-muted">{item.description}</span>}
          <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="num font-semibold">{money(item.priceMinor)}</span>
            <RatingBadge rating={item.rating} />
          </span>
        </span>
        {item.imageUrl && (
          <Picture src={item.imageUrl} text={item.name} kind="dish" category={category}
            className={`size-22 shrink-0 rounded-[var(--radius-media)] ${item.available ? "" : "grayscale"}`} />
        )}
      </button>
      <div className="shrink-0"><QuantityControl restaurant={restaurant} item={item} /></div>
    </article>
  );
}

const NUTRIENTS = [
  ["kcal", tr("kcal"), ""], ["proteinG", tr("protein"), " " + tr("g")], ["fatG", tr("fat"), " " + tr("g")], ["carbsG", tr("carbs"), " " + tr("g")],
] as const;

/** Everything about one dish: big picture, description, rating, nutrition and adding to the cart. */
export function DishSheet({ restaurant, item, category, onClose }: {
  restaurant: Restaurant; item: MenuItem; category?: string; onClose: () => void;
}) {
  const n = item.nutrition;
  const values = NUTRIENTS.filter(([key]) => n?.[key] != null);
  return (
    <Overlay title={item.name} onClose={onClose} hideTitle
      footer={<QuantityControl restaurant={restaurant} item={item} big />}>
      {item.imageUrl
        ? <Picture src={item.imageUrl} text={item.name} kind="dish" category={category} className="aspect-[4/3] w-full" />
        : <div className="h-14" />}
      <div className="space-y-5 px-4 pb-6 pt-5 sm:px-6">
        <div>
          <div className="flex items-start justify-between gap-4">
            <h3 className="h2">{item.name}</h3>
            <span className="num h2 shrink-0">{money(item.priceMinor)}</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[15px] text-muted">
            <RatingBadge rating={item.rating} className="text-[15px]!" />
            {n?.weightGrams != null && <span className="num">{n.weightGrams} {tr("g")}</span>}
          </div>
        </div>
        {item.description && <p className="text-base leading-relaxed">{item.description}</p>}
        {values.length > 0 && (
          <div>
            <p className="mb-1 text-[15px] font-semibold">{tr("Per portion (approximate)")}</p>
            <dl className="text-[15px]">
              {values.map(([key, label, unit]) => (
                <div key={key} className="flex justify-between gap-4 border-b border-line-soft py-2.5">
                  <dt className="text-muted">{label}</dt>
                  <dd className="num font-medium">{n![key]}{unit}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </Overlay>
  );
}

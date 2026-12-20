import { tr } from "../../i18n";
import { Minus, Plus } from "lucide-react";
import type { MenuItem, Restaurant } from "../../api/types";
import { useCart } from "../../cart/CartContext";
import { Overlay } from "../../components/Overlay";
import { Picture } from "../../components/Picture";
import { RatingBadge } from "../../components/Stars";
import { Button } from "../../components/ui";
import { money } from "../../lib/format";

/** Two columns on phones, then as many 260 px columns as fit. */
export const DISH_GRID = "grid grid-cols-2 gap-3 sm:gap-6 sm:[grid-template-columns:repeat(auto-fill,minmax(260px,1fr))]";

/** + Add, then − n + in its place; "Sold out" or "Closed" instead when it cannot be ordered. */
function QuantityControl({ restaurant, item, big = false }: { restaurant: Restaurant; item: MenuItem; big?: boolean }) {
  const cart = useCart();
  const qty = cart.restaurant?.id === restaurant.id ? cart.lines.find((l) => l.item.id === item.id)?.quantity ?? 0 : 0;
  if (!item.available) return <span className="text-[13px] font-semibold text-muted">{tr("Sold out")}</span>;
  if (!restaurant.openNow) return <span className="text-[13px] font-semibold text-muted">{tr("Closed")}</span>;
  if (qty === 0) {
    return big ? (
      <Button size="lg" className="w-full" onClick={() => cart.add(restaurant, item)}>
        <Plus className="size-5" aria-hidden /> {tr("Add to cart ·")} <span className="num">{money(item.priceMinor)}</span>
      </Button>
    ) : (
      <Button size="sm" className="px-4" onClick={() => cart.add(restaurant, item)} aria-label={tr("Add {{v0}}", { v0: item.name })}>
        <Plus className="size-4" aria-hidden /> {tr("Add")}
      </Button>
    );
  }
  return (
    <div className={`stepper ${big ? "w-full justify-between p-1" : ""}`}>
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

/** Picture on top (4:3), then name, description, rating; price and the add control at the bottom. */
export function DishCard({ restaurant, item, category, onOpen, index = 0 }: {
  restaurant: Restaurant; item: MenuItem; category?: string; onOpen: () => void; index?: number;
}) {
  return (
    <article aria-label={item.name} style={{ "--i": index } as React.CSSProperties}
      className={`enter card card-link group flex flex-col p-2 ${item.available ? "" : "bg-surface-2"}`}>
      {/* picture and text open the details; the add control below stays a separate button */}
      <button type="button" onClick={onOpen} className="flex flex-1 flex-col rounded-[var(--radius-media)] text-left" aria-label={tr("About {{v0}}", { v0: item.name })}>
        <div className="overflow-hidden rounded-[16px]">
          <Picture src={item.imageUrl} text={item.name} kind="dish" category={category}
            className={`media-zoom aspect-[4/3] w-full ${item.available ? "" : "opacity-55 grayscale"}`} />
        </div>
        <div className="flex flex-1 flex-col px-2 pt-3">
          <h3 className="h3 line-clamp-2 max-sm:text-[15px]">{item.name}</h3>
          {item.description && <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-muted">{item.description}</p>}
          <RatingBadge rating={item.rating} className="mt-2" />
        </div>
      </button>
      <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-1 pt-3">
        <span className="num font-bold">{money(item.priceMinor)}</span>
        <QuantityControl restaurant={restaurant} item={item} />
      </div>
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
      <div className="p-2">
        <Picture src={item.imageUrl} text={item.name} kind="dish" category={category}
          className="aspect-[4/3] w-full rounded-[var(--radius-media)]" />
      </div>
      <div className="space-y-6 px-4 pb-6 pt-4 sm:px-6">
        <div>
          <div className="flex items-start justify-between gap-4">
            <h3 className="h2">{item.name}</h3>
            <span className="num shrink-0 pt-1 text-xl font-bold">{money(item.priceMinor)}</span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-4 text-sm text-muted">
            <RatingBadge rating={item.rating} className="text-sm" />
            {n?.weightGrams != null && <span className="num">{n.weightGrams} {tr("g")}</span>}
          </div>
        </div>
        {item.description && <p className="text-[15px] leading-relaxed">{item.description}</p>}
        {values.length > 0 && (
          <div>
            <p className="eyebrow mb-3">{tr("Per portion (approximate)")}</p>
            <dl className="grid grid-cols-4 gap-2 text-center">
              {values.map(([key, label, unit]) => (
                <div key={key} className="flex flex-col-reverse rounded-[var(--radius-field)] bg-surface-2 px-2 py-3 ring-1 ring-inset ring-line-soft">
                  <dt className="text-xs text-muted">{label}</dt>
                  <dd className="num text-lg font-bold">{n![key]}{unit}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </Overlay>
  );
}

import { Minus, Plus } from "lucide-react";
import type { MenuItem, Restaurant } from "../../api/types";
import { useCart } from "../../cart/CartContext";
import { BottomSheet } from "../../components/BottomSheet";
import { Picture } from "../../components/Picture";
import { RatingBadge } from "../../components/Stars";
import { Button } from "../../components/ui";
import { money } from "../../lib/format";

/** Add / − n + for one dish; "Sold out" or "Closed" instead when it cannot be ordered. */
function QuantityControl({ restaurant, item, big = false }: { restaurant: Restaurant; item: MenuItem; big?: boolean }) {
  const cart = useCart();
  const qty = cart.restaurant?.id === restaurant.id ? cart.lines.find((l) => l.item.id === item.id)?.quantity ?? 0 : 0;
  if (!item.available) return <span className="text-xs font-semibold text-ink-muted">Sold out</span>;
  if (!restaurant.openNow) return <span className="text-xs font-semibold text-ink-muted">Closed</span>;
  if (qty === 0) {
    return big ? (
      <Button className="w-full py-3" onClick={() => cart.add(restaurant, item)}>
        <Plus className="size-4" /> Add to cart · {money(item.priceMinor)}
      </Button>
    ) : (
      <Button className="px-3 py-1.5" onClick={() => cart.add(restaurant, item)} aria-label={`Add ${item.name}`}>
        <Plus className="size-4" /> Add
      </Button>
    );
  }
  return (
    <div className={`flex items-center justify-between gap-2 rounded-xl bg-primary-soft p-1 ${big ? "w-full py-2" : ""}`}>
      <button className="rounded-lg p-1 hover:bg-white" aria-label="Remove one"
        onClick={() => cart.setQuantity(item.id, qty - 1)}><Minus className="size-4" /></button>
      <span className="min-w-5 text-center text-sm font-bold">{big ? `${qty} in cart` : qty}</span>
      <button className="rounded-lg p-1 hover:bg-white" aria-label="Add one"
        onClick={() => cart.add(restaurant, item)}><Plus className="size-4" /></button>
    </div>
  );
}

/** A square-ish card: picture on top, then name, rating, price and the add control. */
export function DishCard({ restaurant, item, onOpen }: { restaurant: Restaurant; item: MenuItem; onOpen: () => void }) {
  return (
    <article aria-label={item.name}
      className={`flex flex-col overflow-hidden rounded-[var(--radius-card)] border border-line bg-white ${item.available ? "" : "opacity-60"}`}>
      {/* picture and text open the details; the add control below stays a separate button */}
      <button onClick={onOpen} className="flex flex-1 flex-col text-left" aria-label={`About ${item.name}`}>
        <Picture src={item.imageUrl} text={item.name} className="aspect-[4/3] w-full text-2xl" />
        <div className="flex flex-1 flex-col p-3 pb-0">
          <h3 className="line-clamp-2 font-semibold leading-snug">{item.name}</h3>
          <p className="mt-0.5 line-clamp-2 text-xs text-ink-muted">{item.description}</p>
          <RatingBadge rating={item.rating} className="mt-1.5" />
        </div>
      </button>
      <div className="flex items-center justify-between gap-2 p-3">
        <span className="font-bold">{money(item.priceMinor)}</span>
        <QuantityControl restaurant={restaurant} item={item} />
      </div>
    </article>
  );
}

const NUTRIENTS = [
  ["kcal", "kcal", ""], ["proteinG", "protein", " g"], ["fatG", "fat", " g"], ["carbsG", "carbs", " g"],
] as const;

/** Everything about one dish: big picture, description, rating, nutrition and adding to the cart. */
export function DishSheet({ restaurant, item, onClose }: { restaurant: Restaurant; item: MenuItem; onClose: () => void }) {
  const n = item.nutrition;
  const values = NUTRIENTS.filter(([key]) => n?.[key] != null);
  return (
    <BottomSheet title={item.name} onClose={onClose}>
      <Picture src={item.imageUrl} text={item.name} className="aspect-[4/3] w-full text-5xl" />
      <div className="space-y-4 p-5">
        <div>
          <div className="flex items-start justify-between gap-3">
            <h3 className="text-xl font-bold">{item.name}</h3>
            <span className="shrink-0 text-lg font-bold">{money(item.priceMinor)}</span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-3 text-sm text-ink-muted">
            <RatingBadge rating={item.rating} className="text-sm" />
            {n?.weightGrams != null && <span>{n.weightGrams} g</span>}
          </div>
        </div>
        {item.description && <p className="text-sm">{item.description}</p>}
        {values.length > 0 && (
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-ink-muted">Per portion (approximate)</p>
            <dl className="grid grid-cols-4 gap-2 text-center">
              {values.map(([key, label, unit]) => (
                <div key={key} className="rounded-xl bg-bg px-2 py-2">
                  <dd className="font-bold">{n![key]}{unit}</dd>
                  <dt className="text-xs text-ink-muted">{label}</dt>
                </div>
              ))}
            </dl>
          </div>
        )}
        <QuantityControl restaurant={restaurant} item={item} big />
      </div>
    </BottomSheet>
  );
}

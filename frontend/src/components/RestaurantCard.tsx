import { cuisineLabel } from "../lib/cuisine";
import { tr } from "../i18n";
import { Link } from "react-router";
import type { Restaurant } from "../api/types";
import { openLabel } from "../lib/openingHours";
import { Picture } from "./Picture";

/** Grid for restaurant cards: as many 340 px columns as fit (one on phones). */
export const RESTAURANT_GRID = "grid gap-x-6 gap-y-7 [grid-template-columns:repeat(auto-fill,minmax(min(300px,100%),1fr))]";

/** Closed restaurants stay visible (people browse ahead) but are greyed out and say why. */
export function RestaurantCard({ r, index = 0 }: { r: Restaurant; index?: number }) {
  const open = r.openNow;
  return (
    <Link to={`/restaurants/${r.id}`} aria-label={r.name} style={{ "--i": index } as React.CSSProperties}
      className="enter group block rounded-[var(--radius-media)]">
      <Picture src={r.imageUrl} text={r.name}
        className={`h-41 w-full rounded-[var(--radius-media)] text-4xl ${open ? "" : "opacity-55 grayscale"}`} />
      <div className="mt-2.5 flex items-baseline justify-between gap-3">
        <h2 className="h3 min-w-0 truncate group-hover:text-action">{r.name}</h2>
        {open && <span className="num shrink-0 text-[15px]">{r.avgPrepMinutes + 15}–{r.avgPrepMinutes + 30} {tr("min")}</span>}
      </div>
      <p className="truncate text-sm text-muted">{open ? cuisineLabel(r.cuisine) : openLabel(r)}</p>
    </Link>
  );
}

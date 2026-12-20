import { cuisineLabel } from "../lib/cuisine";
import { tr } from "../i18n";
import { Link } from "react-router";
import { ArrowUpRight, Clock } from "lucide-react";
import type { Restaurant } from "../api/types";
import { openLabel } from "../lib/openingHours";
import { Picture } from "./Picture";

/** Grid for restaurant cards: as many 340 px columns as fit (one on phones). */
export const RESTAURANT_GRID = "grid gap-6 [grid-template-columns:repeat(auto-fill,minmax(min(340px,100%),1fr))]";

/**
 * Closed restaurants stay visible (people browse ahead) but are greyed out, dashed, without hover
 * effects, and say why. index staggers the entrance animation.
 */
export function RestaurantCard({ r, index = 0 }: { r: Restaurant; index?: number }) {
  const open = r.openNow;
  return (
    <Link to={`/restaurants/${r.id}`} aria-label={r.name} style={{ "--i": index } as React.CSSProperties}
      className={`enter group block rounded-[var(--radius-card)] bg-surface p-2 ${
        open
          ? "card-link card-lift border border-line-soft shadow-[var(--shadow-sm)]"
          : "border border-dashed border-line"}`}>
      <div className="relative overflow-hidden rounded-[var(--radius-media)]">
        <Picture src={r.imageUrl} text={r.name}
          className={`h-47 w-full text-4xl ${open ? "media-zoom" : "opacity-55 grayscale"}`} />
        {open ? (
          <>
            <span className="glass-chip absolute bottom-3 left-3 inline-flex items-center gap-1 rounded-full px-3 py-1 text-[13px] font-semibold">
              <Clock className="size-3.5" aria-hidden /> <span className="num">{r.avgPrepMinutes + 15}–{r.avgPrepMinutes + 30} {tr("min")}</span>
            </span>
            <span aria-hidden className="absolute right-3 top-3 flex size-10 items-center justify-center rounded-full bg-ink text-on-dark opacity-0 transition duration-300 ease-[var(--ease-out)] group-hover:opacity-100 group-focus-visible:opacity-100 [transform:translateY(-4px)] group-hover:[transform:none]">
              <ArrowUpRight className="size-5" />
            </span>
          </>
        ) : (
          <span className="absolute bottom-3 left-3 max-w-[calc(100%-24px)] truncate rounded-full bg-ink px-3 py-1 text-[13px] font-semibold text-on-dark">
            {openLabel(r)}
          </span>
        )}
      </div>
      <div className="px-2 pb-2 pt-4">
        <h2 className="h3 truncate">{r.name}</h2>
        <p className="mt-1 line-clamp-1 text-sm">
          <span className="font-medium text-ink">{cuisineLabel(r.cuisine)}</span>
          {r.description && <span className="text-muted"> · {r.description}</span>}
        </p>
      </div>
    </Link>
  );
}

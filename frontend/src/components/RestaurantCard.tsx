import { Link } from "react-router";
import { Clock } from "lucide-react";
import type { Restaurant } from "../api/types";
import { openLabel } from "../lib/openingHours";
import { Picture } from "./Picture";

/** Closed restaurants stay visible (people browse ahead) but are greyed out and say when they open. */
export function RestaurantCard({ r }: { r: Restaurant }) {
  return (
    <Link to={`/restaurants/${r.id}`} aria-label={r.name}
      className={`group overflow-hidden rounded-[var(--radius-card)] border border-line bg-white transition hover:-translate-y-0.5 hover:shadow-lg ${
        r.openNow ? "" : "opacity-70 grayscale-[60%]"}`}>
      <Picture src={r.imageUrl} text={r.name} className="h-32 w-full text-4xl" />
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-bold group-hover:text-primary-dark">{r.name}</h2>
          {r.openNow ? (
            <span className="flex shrink-0 items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold">
              <Clock className="size-3" /> {r.avgPrepMinutes + 15}–{r.avgPrepMinutes + 30} min
            </span>
          ) : (
            <span className="shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-xs font-semibold">{openLabel(r)}</span>
          )}
        </div>
        <p className="mt-1 text-sm text-ink-muted">{r.cuisine} · {r.description}</p>
      </div>
    </Link>
  );
}

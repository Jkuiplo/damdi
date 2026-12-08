import { Link } from "react-router";
import { Clock } from "lucide-react";
import type { Restaurant } from "../api/types";
import { Monogram } from "./ui";

export function RestaurantCard({ r }: { r: Restaurant }) {
  return (
    <Link to={`/restaurants/${r.id}`}
      className="group overflow-hidden rounded-[var(--radius-card)] border border-line bg-white transition hover:-translate-y-0.5 hover:shadow-lg">
      <Monogram text={r.name} className="h-32 text-4xl" />
      <div className="p-4">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-bold group-hover:text-primary-dark">{r.name}</h2>
          <span className="flex shrink-0 items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold">
            <Clock className="size-3" /> {r.avgPrepMinutes + 15}–{r.avgPrepMinutes + 30} min
          </span>
        </div>
        <p className="mt-1 text-sm text-ink-muted">{r.cuisine} · {r.description}</p>
      </div>
    </Link>
  );
}

import { Star } from "lucide-react";
import { useId } from "react";
import type { MenuItem } from "../api/types";
import { ratingText } from "../lib/ratings";

/** A dish's rating: "★ 4.6 (23)", or "★ New" below three ratings. */
export function RatingBadge({ rating, className = "" }: { rating: MenuItem["rating"]; className?: string }) {
  const rated = rating?.average != null;
  return (
    <span className={`inline-flex items-center gap-1 text-xs font-semibold ${className}`}
      aria-label={rated ? `Rated ${ratingText(rating)} of 5 by ${rating!.count} customers` : "New, not enough ratings yet"}>
      <Star className={`size-3.5 ${rated ? "fill-accent text-accent" : "text-ink-muted"}`} aria-hidden />
      {ratingText(rating)}
      {rated && <span className="font-normal text-ink-muted">({rating!.count})</span>}
    </span>
  );
}

/** 1-5 stars to choose from: a radio group, so it works with the keyboard and screen readers. */
export function StarInput({ label, value, onChange, disabled }: {
  label: string; value: number | null; onChange: (stars: number) => void; disabled?: boolean;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} className={`cursor-pointer rounded-md p-0.5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary ${disabled ? "cursor-default" : ""}`}>
          <input type="radio" name={name} value={n} checked={value === n} disabled={disabled}
            onChange={() => onChange(n)} className="sr-only" aria-label={`${n} star${n > 1 ? "s" : ""}`} />
          <Star aria-hidden className={`size-7 transition ${value != null && n <= value ? "fill-accent text-accent" : "text-line"}`} />
        </label>
      ))}
    </div>
  );
}

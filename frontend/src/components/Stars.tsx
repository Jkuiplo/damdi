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
      <Star className={`size-3.5 ${rated ? "fill-spark text-spark" : "text-muted"}`} aria-hidden />
      {ratingText(rating)}
      {rated && <span className="num font-normal text-muted">({rating!.count})</span>}
    </span>
  );
}

/** 1-5 stars to choose from: a radio group, so it works with the keyboard and screen readers. */
export function StarInput({ label, value, onChange, disabled }: {
  label: string; value: number | null; onChange: (stars: number) => void; disabled?: boolean;
}) {
  const name = useId();
  return (
    <div role="radiogroup" aria-label={label} className="flex">
      {[1, 2, 3, 4, 5].map((n) => (
        <label key={n} className={`flex size-11 items-center justify-center rounded-full transition-[background-color,transform] duration-150 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-action ${disabled ? "cursor-default" : "cursor-pointer hover:bg-line-soft active:scale-[.96]"}`}>
          <input type="radio" name={name} value={n} checked={value === n} disabled={disabled}
            onChange={() => onChange(n)} className="sr-only" aria-label={`${n} star${n > 1 ? "s" : ""}`} />
          <Star aria-hidden className={`size-7 transition-colors ${value != null && n <= value ? "fill-spark text-spark" : "text-muted"}`} />
        </label>
      ))}
    </div>
  );
}

import { tr } from "../../i18n";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { X } from "lucide-react";
import { useState } from "react";
import { rateDishes } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { DishRatings } from "../../api/types";
import { StarInput } from "../../components/Stars";
import { Button, Card, ErrorBox, IconButton } from "../../components/ui";

/**
 * "How was the food?": 1-5 stars per dish of a delivered order. Ratings are final, so already
 * rated dishes show their stars read-only. Dishes left without stars can be rated later.
 * collapsed: one line first (restaurant list), the stars open on demand.
 */
export function RateFood({ ratings, onNotNow, collapsed = false }: { ratings: DishRatings; onNotNow?: () => void; collapsed?: boolean }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(!collapsed);
  const [stars, setStars] = useState<Record<string, number>>({});
  const send = useMutation({
    mutationFn: () => rateDishes(ratings.orderId,
      Object.entries(stars).map(([menuItemId, s]) => ({ menuItemId, stars: s }))),
    onSuccess: (updated) => {
      setStars({});
      queryClient.setQueryData(["ratings", ratings.orderId], updated);
      queryClient.invalidateQueries({ queryKey: ["ratings"] });
      queryClient.invalidateQueries({ queryKey: ["to-rate"] });
      queryClient.invalidateQueries({ queryKey: ["menu"] });   // the dishes' averages changed
    },
  });
  const allDone = ratings.dishes.every((d) => d.stars != null);

  if (!open) {
    return (
      <Card label={tr("How was the food?")} className="flex min-h-14 items-center gap-2 border-b py-1.5 border-line-soft">
        <p className="min-w-0 flex-1 text-[15px]">{tr("How was the food?")} <span className="block truncate text-sm text-muted">{ratings.restaurantName}</span></p>
        <button type="button" className="link min-h-11 px-2 text-[15px]" onClick={() => setOpen(true)}>{tr("Rate the food")}</button>
        {onNotNow && <IconButton label={tr("Not now")} onClick={onNotNow} className="-mr-2 text-muted!"><X className="size-4" aria-hidden /></IconButton>}
      </Card>
    );
  }
  return (
    <Card label={tr("How was the food?")} className="card-pad">
      <h2 className="h3">{allDone ? tr("Thank you for rating!") : tr("How was the food?")}</h2>
      <p className="mb-4 mt-1 text-sm text-muted">
        {allDone ? tr("Your stars help other customers choose.") : tr("Your order from {{v0}}. Ratings are anonymous.", { v0: ratings.restaurantName })}
      </p>
      <ul className="divide-y divide-line-soft">
        {ratings.dishes.map((d) => (
          <li key={d.menuItemId} className="flex flex-wrap items-center justify-between gap-2 py-1">
            <span className="text-[15px] font-medium">{d.name}</span>
            <StarInput label={tr("Rating for {{v0}}", { v0: d.name })} value={d.stars ?? stars[d.menuItemId] ?? null}
              disabled={d.stars != null || send.isPending || !ratings.canRate}
              onChange={(s) => setStars({ ...stars, [d.menuItemId]: s })} />
          </li>
        ))}
      </ul>
      {send.error && <div className="mt-4"><ErrorBox>{errorMessage(send.error)}</ErrorBox></div>}
      {!allDone && ratings.canRate && (
        <div className="mt-6 flex flex-wrap gap-2">
          <Button loading={send.isPending} disabled={Object.keys(stars).length === 0} onClick={() => send.mutate()}>
            {tr("Send rating")}
          </Button>
          {onNotNow && <Button variant="ghost" onClick={onNotNow} disabled={send.isPending}>{tr("Not now")}</Button>}
        </div>
      )}
    </Card>
  );
}

import { tr } from "../../i18n";
import { useMutation } from "@tanstack/react-query";
import { CirclePause, CirclePlay } from "lucide-react";
import { setAcceptingOrders } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Restaurant } from "../../api/types";
import { Button, Card, ErrorBox } from "../../components/ui";
import { openLabel } from "../../lib/openingHours";

/** The owner's big switch: pause taking orders right now (kitchen overloaded, holiday) or resume. */
export function PauseSwitch({ restaurant, onChanged }: { restaurant: Restaurant; onChanged: (r: Restaurant) => void }) {
  const toggle = useMutation({
    mutationFn: () => setAcceptingOrders(restaurant.id, !restaurant.acceptingOrders),
    onSuccess: onChanged,
  });
  const paused = !restaurant.acceptingOrders;
  return (
    <Card label={tr("Taking orders")} box className={`card-pad mb-6 flex flex-wrap items-center gap-4 ${paused ? "border-ink! bg-surface-2" : ""}`}>
      <span className={`flex size-12 shrink-0 items-center justify-center rounded-xl max-sm:hidden ${paused ? "bg-ink text-on-dark" : "bg-action-tint text-action"}`}>
        {paused ? <CirclePause className="size-6" aria-hidden /> : <CirclePlay className="size-6" aria-hidden />}
      </span>
      <div className="min-w-0 flex-1 max-sm:basis-full">
        <p className="flex items-center gap-2 text-lg font-bold">
          {!paused && <span className="online-dot" aria-hidden />}
          {paused ? tr("Paused: not taking orders") : tr("Taking orders")}
        </p>
        <p className="mt-1 text-sm text-muted">
          {tr("Customers see:")} <b>{openLabel(restaurant)}</b>.{" "}
          {paused ? tr("Orders already placed are not affected.") : tr("Pause when the kitchen cannot take more orders.")}
        </p>
        {toggle.error && <div className="mt-3"><ErrorBox>{errorMessage(toggle.error)}</ErrorBox></div>}
      </div>
      <Button variant={paused ? "primary" : "danger"} className={`max-sm:w-full ${paused ? "" : "max-sm:bg-surface-2"}`} loading={toggle.isPending} onClick={() => toggle.mutate()}>
        {paused ? tr("Resume taking orders") : tr("Pause orders")}
      </Button>
    </Card>
  );
}

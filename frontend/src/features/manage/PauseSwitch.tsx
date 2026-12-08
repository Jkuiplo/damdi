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
    <Card label="Taking orders" className={`mb-6 flex flex-wrap items-center gap-4 p-5 ${paused ? "border-accent bg-accent-soft/40" : ""}`}>
      {paused ? <CirclePause className="size-8 text-accent" aria-hidden /> : <CirclePlay className="size-8 text-primary-dark" aria-hidden />}
      <div className="min-w-0 flex-1">
        <p className="text-lg font-bold">{paused ? "Paused: not taking orders" : "Taking orders"}</p>
        <p className="text-sm text-ink-muted">
          Customers see: <b>{openLabel(restaurant)}</b>.{" "}
          {paused ? "Orders already placed are not affected." : "Pause when the kitchen cannot take more orders."}
        </p>
        {toggle.error && <div className="mt-2"><ErrorBox>{errorMessage(toggle.error)}</ErrorBox></div>}
      </div>
      <Button variant={paused ? "primary" : "danger"} loading={toggle.isPending} onClick={() => toggle.mutate()}>
        {paused ? "Resume taking orders" : "Pause orders"}
      </Button>
    </Card>
  );
}

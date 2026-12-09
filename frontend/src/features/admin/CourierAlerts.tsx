import { useQuery } from "@tanstack/react-query";
import { BellRing } from "lucide-react";
import { adminOrders, dispatchAlerts } from "../../api/endpoints";
import { POLL } from "../../config";
import { shortId } from "../../lib/format";

/** A ready order still without a courier after this long needs a human. */
const READY_TOO_LONG_MS = 5 * 60_000;

interface Problem { orderId: string; text: string }

/**
 * Orders that need an admin to find a courier: offered to everyone nearby and nobody accepted
 * (courier-service), or ready for 5+ minutes without a courier (order-service; also catches
 * orders that were never offered, e.g. when nobody was online).
 */
export function CourierAlerts({ onOpen }: { onOpen: (orderId: string) => void }) {
  const alerts = useQuery({ queryKey: ["dispatch-alerts"], queryFn: dispatchAlerts, refetchInterval: POLL.orders });
  const ready = useQuery({
    queryKey: ["admin-orders", "READY", "", 0, "alerts"],
    queryFn: () => adminOrders({ status: "READY", page: 0, size: 50 }),
    refetchInterval: POLL.orders,
  });

  const problems: Problem[] = (alerts.data ?? []).map((a) => ({
    orderId: a.orderId,
    text: `${a.restaurantName} → ${a.dropoffAddress}: nobody accepted (${a.offersMade} offer${a.offersMade === 1 ? "" : "s"})`,
  }));
  const now = Date.now();
  for (const o of ready.data?.content ?? []) {
    if (!o.courierId && now - Date.parse(o.updatedAt) > READY_TOO_LONG_MS && !problems.some((p) => p.orderId === o.id)) {
      const mins = Math.floor((now - Date.parse(o.updatedAt)) / 60_000);
      problems.push({ orderId: o.id, text: `${o.restaurantName} → ${o.dropoffAddress}: ready for ${mins} min, no courier` });
    }
  }
  if (problems.length === 0) return null;

  return (
    <div role="alert" className="mb-4 rounded-2xl border border-accent bg-accent-soft p-4 text-sm">
      <p className="mb-2 flex items-center gap-2 font-bold">
        <BellRing className="size-4" /> {problems.length} order{problems.length === 1 ? "" : "s"} need{problems.length === 1 ? "s" : ""} a courier
      </p>
      <ul className="space-y-1">
        {problems.map((p) => (
          <li key={p.orderId}>
            <button className="text-left hover:underline" onClick={() => onOpen(p.orderId)}>
              <span className="font-mono font-semibold">#{shortId(p.orderId)}</span> {p.text}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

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
function useCourierProblems() {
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
  return problems;
}

export function CourierAlertBadge() {
  const count = useCourierProblems().length;
  return count ? <span className="count-badge" aria-label={`${count} awaiting courier`}>{count}</span> : null;
}

export function CourierAlerts({ onOpen }: { onOpen: (orderId: string) => void }) {
  const problems = useCourierProblems();
  if (problems.length === 0) return null;

  return (
    <div role="alert" className="enter mb-6 rounded-[var(--radius-sheet)] bg-ink p-2 text-sm text-on-dark">
      <p className="flex items-center gap-2 px-4 pb-2 pt-3 font-semibold">
        <BellRing className="size-4" aria-hidden /> {problems.length} order{problems.length === 1 ? "" : "s"} need{problems.length === 1 ? "s" : ""} a courier
      </p>
      <ul>
        {problems.map((p) => (
          <li key={p.orderId}>
            <button className="flex min-h-11 w-full items-center gap-2 rounded-[var(--radius-field)] px-4 py-2 text-left transition-colors hover:bg-on-dark/10 focus-visible:outline-on-dark"
              onClick={() => onOpen(p.orderId)}>
              <span className="num font-semibold">#{shortId(p.orderId)}</span> <span className="min-w-0 text-on-dark/80">{p.text}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

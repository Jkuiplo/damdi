import { tr } from "../../i18n";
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
    text: tr("{{v0}} → {{v1}}: nobody accepted ({{v2}} offer{{v3}})", { v0: a.restaurantName, v1: a.dropoffAddress, v2: a.offersMade, v3: a.offersMade === 1 ? "" : "s" }),
  }));
  const now = Date.now();
  for (const o of ready.data?.content ?? []) {
    if (!o.courierId && now - Date.parse(o.updatedAt) > READY_TOO_LONG_MS && !problems.some((p) => p.orderId === o.id)) {
      const mins = Math.floor((now - Date.parse(o.updatedAt)) / 60_000);
      problems.push({ orderId: o.id, text: tr("{{v0}} → {{v1}}: ready for {{v2}} min, no courier", { v0: o.restaurantName, v1: o.dropoffAddress, v2: mins }) });
    }
  }
  return problems;
}

export function CourierAlertBadge() {
  const count = useCourierProblems().length;
  return count ? <span className="count-badge" aria-label={tr("{{v0}} awaiting courier", { v0: count })}>{count}</span> : null;
}

export function CourierAlerts({ onOpen }: { onOpen: (orderId: string) => void }) {
  const problems = useCourierProblems();
  if (problems.length === 0) return null;

  return (
    <div role="alert" className="notice enter mb-6 rounded-[var(--radius-sheet)] bg-ink p-2 text-sm text-on-dark">
      <p className="flex items-center gap-2 px-4 pb-2 pt-3 font-semibold">
        <BellRing className="size-4" aria-hidden /> {problems.length === 1 ? tr("1 order needs a courier") : tr("{{v0}} orders need a courier", { v0: problems.length })}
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

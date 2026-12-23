import { tr } from "../i18n";
import type { Order, OrderStatus } from "../api/types";
import { shortTime } from "../lib/format";
import { statusLabel } from "./StatusBadge";

const STEPS: OrderStatus[] = ["CREATED", "ACCEPTED", "PREPARING", "READY", "PICKED_UP", "DELIVERED"];

/** How far the order is: one segment per step. The words are in StatusTimeline. */
export function StatusProgress({ order }: { order: Order }) {
  const current = STEPS.indexOf(order.status);
  if (current < 0) return null;   // cancelled
  return (
    <div aria-hidden className="grid grid-cols-6 gap-1">
      {STEPS.map((step, i) => (
        <span key={step} className={`h-1 rounded-full transition-colors duration-500 ${i <= current ? "bg-action" : "bg-line-soft"}`} />
      ))}
    </div>
  );
}

/** The steps of the order's life cycle, with the time each one happened; the current one stands out. */
export function StatusTimeline({ order }: { order: Order }) {
  const reachedAt = new Map(order.history.map((h) => [h.to, h.at]));
  const cancelled = order.status === "CANCELLED";
  const cancel = order.history.find((h) => h.to === "CANCELLED");

  return (
    <ol className="space-y-2.5 text-[15px]">
      {STEPS.map((step) => {
        const at = reachedAt.get(step);
        const current = step === order.status;
        return (
          <li key={step} aria-current={current ? "step" : undefined}
            className={`flex justify-between gap-4 ${current ? "font-semibold text-ink" : "text-muted"}`}>
            <span>{statusLabel[step]}</span>
            {at && <span className="num">{shortTime(at)}</span>}
          </li>
        );
      })}
      {cancelled && cancel && (
        <li className="text-danger">
          <span className="flex justify-between gap-4 font-semibold"><span>{tr("Cancelled")}</span><span className="num">{shortTime(cancel.at)}</span></span>
          {cancel.reason && <span className="block text-sm">{cancel.reason}</span>}
        </li>
      )}
    </ol>
  );
}

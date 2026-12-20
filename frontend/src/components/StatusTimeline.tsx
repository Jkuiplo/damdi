import { tr } from "../i18n";
import { Check, X } from "lucide-react";
import type { Order, OrderStatus } from "../api/types";
import { shortTime } from "../lib/format";
import { statusLabel } from "./StatusBadge";

const STEPS: OrderStatus[] = ["CREATED", "ACCEPTED", "PREPARING", "READY", "PICKED_UP", "DELIVERED"];

/** Vertical timeline of the order life cycle, with the time each step happened. */
export function StatusTimeline({ order }: { order: Order }) {
  const reachedAt = new Map(order.history.map((h) => [h.to, h.at]));
  const cancelled = order.status === "CANCELLED";
  const currentIndex = STEPS.indexOf(order.status);
  const cancel = order.history.find((h) => h.to === "CANCELLED");

  return (
    <ol className="space-y-0">
      {STEPS.map((step, i) => {
        const at = reachedAt.get(step);
        const done = !!at && (cancelled || i <= currentIndex);
        const current = !cancelled && i === currentIndex && step !== "DELIVERED";
        return (
          <li key={step} className="relative flex gap-3 pb-6 last:pb-0">
            {i < STEPS.length - 1 && (
              <span className={`absolute left-[11px] top-6 h-[calc(100%-1.25rem)] w-0.5 transition-colors duration-500 ${done ? "bg-ink" : "bg-line"}`} />
            )}
            <span
              className={`relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors duration-500 ${
                done ? "border-ink bg-ink text-on-dark" : "border-line bg-surface"
              } ${current ? "ring-4 ring-action-tint" : ""}`}
            >
              {done && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
            </span>
            <div className="-mt-0.5">
              <p className={`text-sm font-semibold ${done ? "text-ink" : "text-muted"}`}>{statusLabel[step]}</p>
              {at && <p className="num text-xs text-muted">{shortTime(at)}</p>}
            </div>
          </li>
        );
      })}
      {cancelled && cancel && (
        <li className="flex gap-3 pt-4">
          <span className="flex size-6 items-center justify-center rounded-full bg-danger text-on-dark">
            <X className="size-3.5" strokeWidth={3} aria-hidden />
          </span>
          <div className="-mt-0.5">
            <p className="text-sm font-semibold text-danger">{tr("Cancelled")}</p>
            <p className="text-xs text-muted">
              {shortTime(cancel.at)}
              {cancel.reason ? ` · ${cancel.reason}` : ""}
            </p>
          </div>
        </li>
      )}
    </ol>
  );
}

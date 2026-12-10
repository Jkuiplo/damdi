import type { OrderStatus } from "../api/types";

// Status is never color-alone: the label is always printed. Waiting = neutral, in the kitchen =
// action tint, ready = action, on the way = ink, delivered = green dot, cancelled = danger tint.
const styles: Record<OrderStatus, string> = {
  CREATED: "bg-surface text-ink ring-1 ring-inset ring-line",
  ACCEPTED: "bg-action-tint text-ink",
  PREPARING: "bg-action-tint text-ink",
  READY: "bg-action text-on-dark",
  PICKED_UP: "bg-ink text-on-dark",
  DELIVERED: "bg-surface text-ink ring-1 ring-inset ring-line",
  CANCELLED: "bg-danger-tint text-danger-hover",
};

export const statusLabel: Record<OrderStatus, string> = {
  CREATED: "New",
  ACCEPTED: "Accepted",
  PREPARING: "Preparing",
  READY: "Ready for pickup",
  PICKED_UP: "On the way",
  DELIVERED: "Delivered",
  CANCELLED: "Cancelled",
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${styles[status]}`}>
      {status === "DELIVERED" && <span className="size-2 rounded-full bg-success" aria-hidden />}
      {statusLabel[status]}
    </span>
  );
}

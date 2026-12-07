import type { OrderStatus } from "../api/types";

// Status is never color-alone: the label is always printed.
const styles: Record<OrderStatus, string> = {
  CREATED: "bg-accent-soft text-ink",
  ACCEPTED: "bg-primary-soft text-ink",
  PREPARING: "bg-primary-soft text-ink",
  READY: "bg-primary text-ink",
  PICKED_UP: "bg-ink text-white",
  DELIVERED: "bg-white text-primary-dark border border-primary",
  CANCELLED: "bg-danger-soft text-danger",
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
    <span className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${styles[status]}`}>
      {statusLabel[status]}
    </span>
  );
}

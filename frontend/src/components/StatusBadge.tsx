import { tr } from "../i18n";
import type { OrderStatus } from "../api/types";

// Plain words, no badge shape. Color only supports the label: open orders = action, delivered =
// quiet, cancelled = danger.
const styles: Record<OrderStatus, string> = {
  CREATED: "font-medium text-action",
  ACCEPTED: "font-medium text-action",
  PREPARING: "font-medium text-action",
  READY: "font-medium text-action",
  PICKED_UP: "font-medium text-action",
  DELIVERED: "text-muted",
  CANCELLED: "text-danger",
};

export const statusLabel: Record<OrderStatus, string> = {
  CREATED: tr("New"),
  ACCEPTED: tr("Accepted"),
  PREPARING: tr("Preparing"),
  READY: tr("Ready for pickup"),
  PICKED_UP: tr("On the way"),
  DELIVERED: tr("Delivered"),
  CANCELLED: tr("Cancelled"),
};

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <span className={`whitespace-nowrap text-sm ${styles[status]}`}>
      {statusLabel[status]}
    </span>
  );
}

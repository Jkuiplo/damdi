import { tr } from "../../i18n";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Receipt } from "lucide-react";
import { myOrders, ordersToRate } from "../../api/endpoints";
import { StatusBadge } from "../../components/StatusBadge";
import { EmptyState, PageHeader, Spinner } from "../../components/ui";
import { POLL } from "../../config";
import { dateTime, money } from "../../lib/format";

export function OrdersPage() {
  const { data, isLoading } = useQuery({ queryKey: ["my-orders"], queryFn: myOrders, refetchInterval: POLL.orders });
  const toRate = useQuery({ queryKey: ["to-rate"], queryFn: ordersToRate });
  const rateable = new Set(toRate.data?.map((r) => r.orderId));
  if (isLoading) return <Spinner />;
  const active = data?.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED") ?? [];
  const past = data?.filter((o) => o.status === "DELIVERED" || o.status === "CANCELLED") ?? [];

  return (
    <div>
      <PageHeader title={tr("My orders")} />
      {data?.length === 0 && <EmptyState icon={<Receipt />} title={tr("No orders yet")} />}
      {active.length > 0 && <h2 className="h3 mb-3">{tr("In progress")}</h2>}
      {active.length > 0 && <div className="mb-8 space-y-2">{active.map((o, i) => <OrderRow key={o.id} order={o} index={i} active />)}</div>}
      {past.length > 0 && <h2 className="h3">{tr("History")}</h2>}
      <div>{past.map((o, i) => <OrderRow key={o.id} order={o} index={i} rate={rateable.has(o.id)} />)}</div>
    </div>
  );
}

/** active: a tinted block that stands out; past orders are plain lines. */
function OrderRow({ order, rate = false, active = false, index = 0 }: {
  order: import("../../api/types").Order; rate?: boolean; active?: boolean; index?: number;
}) {
  return (
    <Link to={`/orders/${order.id}`} style={{ "--i": index } as React.CSSProperties}
      className={`enter group flex items-center gap-3 ${active ? "rounded-[var(--radius-card)] bg-action-tint p-4" : "border-b border-line-soft py-4"}`}>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <p className="h3 min-w-0 truncate group-hover:text-action">{order.restaurantName}</p>
          <span className="num shrink-0 font-medium">{money(order.totalMinor)}</span>
        </div>
        <p className="truncate text-sm text-muted">{order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</p>
        <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-sm text-muted">
          <StatusBadge status={order.status} /> <span className="num">{dateTime(order.createdAt)}</span>
          {rate && <span className="font-medium text-action">{tr("Rate the food")}</span>}
        </p>
      </div>
      <ChevronRight className="size-5 shrink-0 text-muted" aria-hidden />
    </Link>
  );
}

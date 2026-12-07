import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Receipt } from "lucide-react";
import { myOrders } from "../../api/endpoints";
import { StatusBadge } from "../../components/StatusBadge";
import { Card, EmptyState, PageHeader, Spinner } from "../../components/ui";
import { POLL } from "../../config";
import { dateTime, money } from "../../lib/format";

export function OrdersPage() {
  const { data, isLoading } = useQuery({ queryKey: ["my-orders"], queryFn: myOrders, refetchInterval: POLL.orders });
  if (isLoading) return <Spinner />;
  const active = data?.filter((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED") ?? [];
  const past = data?.filter((o) => o.status === "DELIVERED" || o.status === "CANCELLED") ?? [];

  return (
    <div>
      <PageHeader title="My orders" />
      {data?.length === 0 && <EmptyState icon={<Receipt />} title="No orders yet" />}
      {active.length > 0 && <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">In progress</h2>}
      <div className="mb-6 space-y-3">{active.map((o) => <OrderRow key={o.id} order={o} />)}</div>
      {past.length > 0 && <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">History</h2>}
      <div className="space-y-3">{past.map((o) => <OrderRow key={o.id} order={o} />)}</div>
    </div>
  );
}

function OrderRow({ order }: { order: import("../../api/types").Order }) {
  return (
    <Link to={`/orders/${order.id}`}>
      <Card className="flex items-center gap-4 p-4 transition hover:border-primary">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold">{order.restaurantName}</p>
            <StatusBadge status={order.status} />
          </div>
          <p className="mt-1 truncate text-sm text-ink-muted">
            {dateTime(order.createdAt)} · {order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
          </p>
        </div>
        <span className="font-semibold">{money(order.totalMinor)}</span>
        <ChevronRight className="size-4 text-ink-muted" />
      </Card>
    </Link>
  );
}

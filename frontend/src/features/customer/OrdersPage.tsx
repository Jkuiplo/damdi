import { tr } from "../../i18n";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, Receipt, Star } from "lucide-react";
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
      {active.length > 0 && <h2 className="eyebrow mb-4">{tr("In progress")}</h2>}
      <div className="mb-12 space-y-3">{active.map((o, i) => <OrderRow key={o.id} order={o} index={i} />)}</div>
      {past.length > 0 && <h2 className="eyebrow mb-4">{tr("History")}</h2>}
      <div className="space-y-3">{past.map((o, i) => <OrderRow key={o.id} order={o} index={i} rate={rateable.has(o.id)} />)}</div>
    </div>
  );
}

function OrderRow({ order, rate = false, index = 0 }: { order: import("../../api/types").Order; rate?: boolean; index?: number }) {
  return (
    <Link to={`/orders/${order.id}`} style={{ "--i": index } as React.CSSProperties}
      className="enter card card-link group flex items-center gap-4 p-4 sm:px-6">
      <div className="contents">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <p className="h3">{order.restaurantName}</p>
            <StatusBadge status={order.status} />
            {rate && (
              <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-3 py-1 text-xs font-semibold ring-1 ring-inset ring-line">
                <Star className="size-3 fill-spark text-spark" aria-hidden /> {tr("Rate the food")}
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-sm text-muted">
            {dateTime(order.createdAt)} · {order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}
          </p>
        </div>
        <span className="num font-semibold">{money(order.totalMinor)}</span>
        <ChevronRight className="size-5 text-muted transition-transform duration-200 group-hover:translate-x-1" aria-hidden />
      </div>
    </Link>
  );
}

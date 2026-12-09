import { useState } from "react";
import { useSearchParams } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert, X } from "lucide-react";
import { CourierAlerts } from "./CourierAlerts";
import { ReassignCourier } from "./ReassignCourier";
import { adminOrders, forceStatus, getOrder, listRestaurants } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Order, OrderStatus } from "../../api/types";
import { StatusBadge, statusLabel } from "../../components/StatusBadge";
import { Button, Card, ErrorBox, Field, Input, PageHeader, Select, Spinner } from "../../components/ui";
import { POLL } from "../../config";
import { dateTime, money, shortId } from "../../lib/format";
import { DeliveryMap } from "../../map/DeliveryMap";
import { useLiveDelivery } from "../../map/useLiveDelivery";
import { addressDetails, paymentText } from "../../lib/address";

const ALL: OrderStatus[] = ["CREATED", "ACCEPTED", "PREPARING", "READY", "PICKED_UP", "DELIVERED", "CANCELLED"];

export function AdminOrdersPage() {
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "";
  const restaurantId = params.get("restaurant") ?? "";
  const page = Number(params.get("page") ?? 0);
  const [selected, setSelected] = useState<string | null>(null);
  const restaurants = useQuery({ queryKey: ["restaurants-all"], queryFn: () => listRestaurants("", true) });
  const list = useQuery({
    queryKey: ["admin-orders", status, restaurantId, page],
    queryFn: () => adminOrders({ status: status || undefined, restaurantId: restaurantId || undefined, page, size: 15 }),
    refetchInterval: POLL.orders,
    placeholderData: keepPreviousData,
  });
  const setFilter = (k: string, v: string) => {
    const next = new URLSearchParams(params);
    if (v) next.set(k, v); else next.delete(k);
    next.delete("page");
    setParams(next);
  };

  return (
    <div>
      <PageHeader title="Orders" subtitle="Every order on the platform. Click one to inspect or override." />
      <CourierAlerts onOpen={setSelected} />
      <div className="mb-4 grid gap-3 sm:max-w-xl sm:grid-cols-2">
        <Select value={status} onChange={(e) => setFilter("status", e.target.value)} aria-label="Status">
          <option value="">All statuses</option>
          {ALL.map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
        </Select>
        <Select value={restaurantId} onChange={(e) => setFilter("restaurant", e.target.value)} aria-label="Restaurant">
          <option value="">All restaurants</option>
          {restaurants.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
      </div>
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-line text-left text-xs text-ink-muted">
            <tr>{["Order", "Placed", "Restaurant", "Deliver to", "Status", "Total"].map((h) =>
              <th key={h} className={`px-4 py-3 font-semibold ${h === "Total" ? "text-right" : ""}`}>{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.data?.content.map((o) => (
              <tr key={o.id} onClick={() => setSelected(o.id)} className="cursor-pointer hover:bg-primary-soft/50">
                <td className="px-4 py-3 font-mono font-semibold">#{shortId(o.id)}</td>
                <td className="px-4 py-3 text-ink-muted">{dateTime(o.createdAt)}</td>
                <td className="px-4 py-3">{o.restaurantName}</td>
                <td className="max-w-48 truncate px-4 py-3 text-ink-muted">{o.dropoffAddress}</td>
                <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                <td className="px-4 py-3 text-right tabular-nums">{money(o.totalMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.isLoading && <Spinner />}
      </Card>
      {list.data && (
        <div className="mt-3 flex items-center justify-between text-sm text-ink-muted">
          <span>{list.data.totalElements} orders</span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" disabled={page === 0} onClick={() => setFilter("page", String(page - 1))}>Previous</Button>
            <span>Page {page + 1} / {Math.max(1, list.data.totalPages)}</span>
            <Button variant="secondary" disabled={page + 1 >= list.data.totalPages}
              onClick={() => { const n = new URLSearchParams(params); n.set("page", String(page + 1)); setParams(n); }}>Next</Button>
          </div>
        </div>
      )}
      {selected && <OrderDrawer id={selected} onClose={() => setSelected(null)} />}
    </div>
  );
}

function OrderDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { data } = useQuery({ queryKey: ["order", id], queryFn: () => getOrder(id), refetchInterval: POLL.orders });
  return (
    <div className="fixed inset-0 z-30 flex justify-end bg-ink/30" onClick={onClose}>
      <aside className="h-full w-full max-w-xl overflow-y-auto bg-bg p-5 shadow-xl" onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal aria-label="Order details">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">Order #{shortId(id)}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white" aria-label="Close"><X className="size-5" /></button>
        </div>
        {!data ? <Spinner /> : <OrderDetails order={data} />}
      </aside>
    </div>
  );
}

function OrderDetails({ order }: { order: Order }) {
  const live = useLiveDelivery(order);
  return (
    <div className="space-y-4">
      <Card className="space-y-1 p-4 text-sm">
        <div className="flex items-center justify-between"><StatusBadge status={order.status} /><span className="font-bold">{money(order.totalMinor)}</span></div>
        <p><span className="text-ink-muted">From:</span> {order.restaurantName}, {order.restaurantAddress}</p>
        <p><span className="text-ink-muted">To:</span> {order.dropoffAddress}
          {addressDetails(order.address) && `, ${addressDetails(order.address)}`}</p>
        {order.contactPhone && <p><span className="text-ink-muted">Phone:</span> {order.contactPhone}</p>}
        <p><span className="text-ink-muted">Payment:</span> {paymentText(order.paymentMethod, order.paymentStatus)}</p>
        <p><span className="text-ink-muted">Items:</span> {order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</p>
        <p><span className="text-ink-muted">Courier:</span> {order.courierId ? (live.courierName ?? shortId(order.courierId)) : "not assigned"}</p>
      </Card>
      <DeliveryMap live={live} order={order} className="h-64" />
      <ReassignCourier order={order} />
      <ForceStatus order={order} />
      <Card className="p-4">
        <h3 className="mb-2 font-bold">Audit trail</h3>
        <ol className="space-y-2 text-sm">
          {order.history.map((h, i) => (
            <li key={i} className="flex gap-3">
              <span className="w-28 shrink-0 text-ink-muted">{dateTime(h.at)}</span>
              <span>
                {h.from ? `${statusLabel[h.from]} → ` : ""}<b>{statusLabel[h.to]}</b>
                <span className="text-ink-muted"> by {h.actorRole.toLowerCase().replace("_", " ")}</span>
                {h.forced && <span className="ml-1 rounded bg-accent-soft px-1.5 text-xs font-semibold">forced</span>}
                {h.reason && <span className="block text-xs text-ink-muted">“{h.reason}”</span>}
              </span>
            </li>
          ))}
        </ol>
      </Card>
    </div>
  );
}

function ForceStatus({ order }: { order: Order }) {
  const queryClient = useQueryClient();
  const [to, setTo] = useState<OrderStatus>(order.status === "CANCELLED" ? "CREATED" : "CANCELLED");
  const [reason, setReason] = useState("");
  const force = useMutation({
    mutationFn: () => forceStatus(order.id, to, reason.trim()),
    onSuccess: (o) => {
      setReason("");
      queryClient.setQueryData(["order", o.id], o);
      queryClient.invalidateQueries({ queryKey: ["admin-orders"] });
    },
  });
  return (
    <Card className="border-accent/50 p-4">
      <h3 className="mb-1 flex items-center gap-1.5 font-bold"><ShieldAlert className="size-4 text-accent" /> Override status</h3>
      <p className="mb-3 text-xs text-ink-muted">Bypasses the normal life cycle. The reason is stored in the audit trail.</p>
      <div className="grid gap-3 sm:grid-cols-[160px_1fr]">
        <Field label="New status">
          <Select value={to} onChange={(e) => setTo(e.target.value as OrderStatus)}>
            {ALL.filter((s) => s !== order.status).map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
          </Select>
        </Field>
        <Field label="Reason">
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Customer called support" />
        </Field>
      </div>
      {force.error && <div className="mt-3"><ErrorBox>{errorMessage(force.error)}</ErrorBox></div>}
      <Button variant="accent" className="mt-3" disabled={!reason.trim()} loading={force.isPending} onClick={() => force.mutate()}>
        {to === "CANCELLED" ? "Cancel order" : `Set to ${statusLabel[to]}`}
      </Button>
    </Card>
  );
}

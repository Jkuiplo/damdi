import { roleName, tr } from "../../i18n";
import { useState } from "react";
import { useSearchParams } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ShieldAlert } from "lucide-react";
import { CourierAlerts } from "./CourierAlerts";
import { ReassignCourier } from "./ReassignCourier";
import { adminOrders, photos, forceStatus, getOrder, listRestaurants } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Order, OrderStatus } from "../../api/types";
import { StatusBadge, statusLabel } from "../../components/StatusBadge";
import { Overlay } from "../../components/Overlay";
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
      <PageHeader title={tr("Orders")} subtitle={tr("Every order on the platform. Click one to inspect or override.")} />
      <CourierAlerts onOpen={setSelected} />
      <div className="mb-6 grid gap-4 sm:max-w-xl sm:grid-cols-2">
        <Select value={status} onChange={(e) => setFilter("status", e.target.value)} aria-label={tr("Status")}>
          <option value="">{tr("All statuses")}</option>
          {ALL.map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
        </Select>
        <Select value={restaurantId} onChange={(e) => setFilter("restaurant", e.target.value)} aria-label={tr("Restaurant")}>
          <option value="">{tr("All restaurants")}</option>
          {restaurants.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
        </Select>
      </div>
      <Card className="overflow-x-auto p-2">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="text-left">
            <tr>{[tr("Order"), tr("Placed"), tr("Restaurant"), tr("Deliver to"), tr("Status"), tr("Total")].map((h) =>
              <th key={h} className={`eyebrow px-4 py-3 ${h === tr("Total") ? "text-right" : ""}`}>{h}</th>)}</tr>
          </thead>
          <tbody>
            {list.data?.content.map((o) => (
              <tr key={o.id} onClick={() => setSelected(o.id)} tabIndex={0} aria-label={tr("Order #{{v0}}", { v0: shortId(o.id) })}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setSelected(o.id); } }}
                className="row-hover cursor-pointer border-t border-line-soft focus-visible:-outline-offset-2">
                <td className="num px-4 py-3 font-semibold">#{shortId(o.id)}</td>
                <td className="num px-4 py-3 text-muted">{dateTime(o.createdAt)}</td>
                <td className="px-4 py-3">{o.restaurantName}</td>
                <td className="max-w-48 truncate px-4 py-3 text-muted">{o.dropoffAddress}</td>
                <td className="px-4 py-3"><StatusBadge status={o.status} /></td>
                <td className="num px-4 py-3 text-right font-semibold">{money(o.totalMinor)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.isLoading && <Spinner />}
      </Card>
      {list.data && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-4 text-sm text-muted">
          <span className="num">{list.data.totalElements} {tr("orders")}</span>
          <div className="flex items-center gap-2">
            <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => setFilter("page", String(page - 1))}>{tr("Previous")}</Button>
            <span className="num">{tr("Page")} {page + 1} / {Math.max(1, list.data.totalPages)}</span>
            <Button variant="secondary" size="sm" disabled={page + 1 >= list.data.totalPages}
              onClick={() => { const n = new URLSearchParams(params); n.set("page", String(page + 1)); setParams(n); }}>{tr("Next")}</Button>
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
    <Overlay title={tr("Order #{{v0}}", { v0: shortId(id) })} label={tr("Order details")} onClose={onClose} wide>
      <div className="px-4 pb-6 sm:px-6">{!data ? <Spinner /> : <OrderDetails order={data} />}</div>
    </Overlay>
  );
}

function OrderDetails({ order }: { order: Order }) {
  const live = useLiveDelivery(order);
  return (
    <div className="space-y-4">
      <div className="inset space-y-1 p-4 text-sm">
        <div className="mb-2 flex items-center justify-between"><StatusBadge status={order.status} /><span className="num text-lg font-bold">{money(order.totalMinor)}</span></div>
        <p><span className="text-muted">{tr("From:")}</span> {order.restaurantName}, {order.restaurantAddress}</p>
        <p><span className="text-muted">{tr("To:")}</span> {order.dropoffAddress}
          {addressDetails(order.address) && `, ${addressDetails(order.address)}`}</p>
        {order.contactPhone && <p><span className="text-muted">{tr("Phone:")}</span> <span className="num">{order.contactPhone}</span></p>}
        <p><span className="text-muted">{tr("Payment:")}</span> {paymentText(order.paymentMethod, order.paymentStatus)}</p>
        <p><span className="text-muted">{tr("Items:")}</span> {order.items.map((i) => `${i.quantity}× ${i.name}`).join(", ")}</p>
        <p><span className="text-muted">{tr("Courier:")}</span> {order.courierId ? (live.courierName ?? shortId(order.courierId)) : tr("not assigned")}</p>
      </div>
      <DeliveryMap live={live} order={order} className="h-64" />
      {order.status === "DELIVERED" && order.courierId && <DeliveryProof key={order.id} id={order.id} />}
      <ReassignCourier order={order} />
      <ForceStatus order={order} />
      <section className="pt-2">
        <h3 className="eyebrow mb-4">{tr("Audit trail")}</h3>
        <ol className="space-y-3 text-sm">
          {order.history.map((h, i) => (
            <li key={i} className="flex gap-4">
              <span className="num w-28 shrink-0 text-muted">{dateTime(h.at)}</span>
              <span className="min-w-0">
                {h.from ? `${statusLabel[h.from]} → ` : ""}<b>{statusLabel[h.to]}</b>
                <span className="text-muted"> {tr("by")} {roleName(h.actorRole)}</span>
                {h.forced && <span className="ml-2 rounded-full bg-ink px-2 py-px text-xs font-semibold text-on-dark">{tr("forced")}</span>}
                {h.reason && <span className="block text-[13px] text-muted">“{h.reason}”</span>}
              </span>
            </li>
          ))}
        </ol>
      </section>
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
    <Card className="p-4">
      <h3 className="flex items-center gap-2 font-semibold"><ShieldAlert className="size-4 text-danger" aria-hidden /> {tr("Override status")}</h3>
      <p className="mb-4 mt-1 text-[13px] text-muted">{tr("Bypasses the normal life cycle. The reason is stored in the audit trail.")}</p>
      <div className="grid gap-4 sm:grid-cols-[180px_1fr]">
        <Field label={tr("New status")}>
          <Select value={to} onChange={(e) => setTo(e.target.value as OrderStatus)}>
            {ALL.filter((s) => s !== order.status).map((s) => <option key={s} value={s}>{statusLabel[s]}</option>)}
          </Select>
        </Field>
        <Field label={tr("Reason")}>
          <Input value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr("e.g. Customer called support")} />
        </Field>
      </div>
      {force.error && <div className="mt-4"><ErrorBox>{errorMessage(force.error)}</ErrorBox></div>}
      <Button variant="danger" className="mt-4 bg-danger-tint text-danger-hover" disabled={!reason.trim()} loading={force.isPending} onClick={() => force.mutate()}>
        {to === "CANCELLED" ? tr("Cancel order") : tr("Set to {{v0}}", { v0: statusLabel[to] })}
      </Button>
    </Card>
  );
}

function DeliveryProof({ id }: { id: string }) {
  const proof = useQuery({
    queryKey: ["photos", id],
    queryFn: () => photos(id),
    staleTime: 0,
  });
  const [failed, setFailed] = useState(false);
  const verified = proof.data?.find(p => p.status === "VERIFIED" && p.downloadUrl);
  const src = verified?.downloadUrl;
  return (
    <section className="inset space-y-3 p-4">
      <h3 className="font-semibold">{tr("Delivery proof")}</h3>
      {proof.isLoading ? <Spinner /> : src && !failed ? (
        <a href={src} target="_blank" rel="noreferrer" className="block">
          <img src={src} alt={tr("Delivery photo (verified)")} onError={() => setFailed(true)}
            className="max-h-96 w-full rounded-[var(--radius-media)] object-contain" />
          <span className="mt-2 block text-sm text-muted">{dateTime(verified.verifiedAt ?? verified.createdAt)} · {tr("Open original")}</span>
        </a>
      ) : (
        <div className="flex items-center justify-between gap-3 text-sm text-muted">
          {tr("Delivery photo unavailable")}
          <Button size="sm" variant="secondary" loading={proof.isFetching}
            onClick={async () => { await proof.refetch(); setFailed(false); }}>{tr("Retry")}</Button>
        </div>
      )}
    </section>
  );
}

import { tr } from "../../i18n";
import { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChefHat, Clock, Inbox } from "lucide-react";
import { restaurantOrders, transition } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Order, OrderStatus } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Overlay, useOverlayClose } from "../../components/Overlay";
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Spinner } from "../../components/ui";
import { POLL } from "../../config";
import { shortId, shortTime } from "../../lib/format";
import { TodayTiles } from "./TodayTiles";

// Columns of the live queue. Staff never see prices or totals (the API omits them).
const COLUMNS: { status: OrderStatus; title: string }[] = [
  { status: "CREATED", title: tr("New") },
  { status: "ACCEPTED", title: tr("Accepted") },
  { status: "PREPARING", title: tr("Preparing") },
  { status: "READY", title: tr("Ready / waiting for courier") },
];

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  CREATED: { to: "ACCEPTED", label: tr("Accept") },
  ACCEPTED: { to: "PREPARING", label: tr("Start cooking") },
  PREPARING: { to: "READY", label: tr("Mark ready") },
};

export function KitchenPage() {
  const { user } = useAuth();
  const restaurantId = user!.restaurantId!;
  const queryClient = useQueryClient();
  const { data, isLoading, error } = useQuery({
    queryKey: ["kitchen", restaurantId],
    queryFn: () => restaurantOrders(restaurantId, true),
    refetchInterval: POLL.orders,
  });
  const [cancelling, setCancelling] = useState<Order | null>(null);
  // sound, title flash and the "new orders waiting" banner: StaffLayout (useKitchenAlerts)
  const cancelClose = useRef<((force?: boolean) => void) | null>(null);
  // orders that appeared after the page was opened get a short highlight (display only)
  const seen = useRef<Set<string> | null>(null);
  const fresh = new Set<string>();
  if (data) {
    if (seen.current) data.forEach((o) => { if (!seen.current!.has(o.id)) fresh.add(o.id); });
    seen.current = new Set([...(seen.current ?? []), ...data.map((o) => o.id)]);
  }

  const move = useMutation({
    mutationFn: ({ id, to, reason }: { id: string; to: OrderStatus; reason?: string }) => transition(id, to, reason),
    onSuccess: (_, v) => {
      if (v.to === "CANCELLED") cancelClose.current?.(true); else setCancelling(null);
      queryClient.invalidateQueries({ queryKey: ["kitchen", restaurantId] });
    },
  });

  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox>{errorMessage(error)}</ErrorBox>;
  const onTheWay = data?.filter((o) => o.status === "PICKED_UP") ?? [];

  return (
    <div>
      <PageHeader title={tr("Order queue")} subtitle={tr("Updates automatically")} />
      <TodayTiles restaurantId={restaurantId} />
      {move.error && <div className="mb-4"><ErrorBox>{errorMessage(move.error)}</ErrorBox></div>}
      {data?.length === 0 && <EmptyState icon={<ChefHat />} title={tr("No open orders")}>{tr("New orders appear here automatically.")}</EmptyState>}
      <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const orders = data?.filter((o) => o.status === col.status) ?? [];
          return (
            <section key={col.status} aria-label={col.title} className="rounded-[var(--radius-card)] bg-line-soft/60 p-2">
              <h2 className="flex min-h-11 items-center justify-between gap-2 px-3 text-sm font-semibold">
                {col.title}
                <span className={`num inline-flex h-6 min-w-6 items-center justify-center rounded-full px-2 text-xs font-bold ${
                  orders.length ? "bg-ink text-on-dark" : "bg-surface text-muted"}`}>{orders.length}</span>
              </h2>
              <div className="space-y-2">
                {orders.length === 0 && (
                  <div className="flex items-center justify-center py-6 text-muted" aria-hidden><Inbox className="size-5" strokeWidth={1.5} /></div>
                )}
                {orders.map((o) => (
                  <TicketCard key={o.id} order={o} fresh={fresh.has(o.id)}
                    busy={move.isPending && move.variables?.id === o.id}
                    onNext={() => NEXT[o.status] && move.mutate({ id: o.id, to: NEXT[o.status]!.to })}
                    onCancel={() => setCancelling(o)} />
                ))}
              </div>
            </section>
          );
        })}
      </div>
      {onTheWay.length > 0 && (
        <p className="num mt-6 text-sm text-muted">
          {tr("On the way to customers:")} {onTheWay.map((o) => `#${shortId(o.id)}`).join(", ")}
        </p>
      )}
      {cancelling && (
        <CancelDialog order={cancelling} busy={move.isPending} onClose={() => setCancelling(null)} closeRef={cancelClose}
          onConfirm={(reason) => move.mutate({ id: cancelling.id, to: "CANCELLED", reason })} />
      )}
    </div>
  );
}

function TicketCard({ order, busy, onNext, onCancel, fresh = false }: {
  order: Order; busy: boolean; onNext: () => void; onCancel: () => void; fresh?: boolean;
}) {
  const next = NEXT[order.status];
  const readyBy = new Date(new Date(order.createdAt).getTime() + order.prepMinutes * 60_000);
  const late = order.status !== "READY" && readyBy < new Date();
  return (
    <Card label={tr("Order #{{v0}}", { v0: shortId(order.id) })} className={`enter p-4 ${fresh ? "fresh" : ""} ${late ? "border-danger/40" : ""}`}>
      <p className="num flex items-center justify-between gap-2 text-[15px] font-bold tracking-tight">
        #{shortId(order.id)}
        {order.status === "CREATED" && (
          <span className="rounded-full bg-ink px-2 py-1 text-[11px] font-bold tracking-[0.08em] text-on-dark">{tr("NEW")}</span>
        )}
      </p>
      <p className={`num mt-1 flex items-center gap-1 text-[13px] ${late ? "font-semibold text-danger" : "text-muted"}`}>
        <Clock className="size-3.5 shrink-0" aria-hidden /> {shortTime(order.createdAt)} {tr("· ready by")} {shortTime(readyBy.toISOString())}{late && tr(" (late)")}
      </p>
      <ul className="my-3 space-y-1 text-[15px]">
        {order.items.map((i) => <li key={i.menuItemId}><b className="num">{i.quantity}×</b> {i.name}</li>)}
      </ul>
      {order.contactPhone && <a className="link mb-2 inline-block" href={`tel:${order.contactPhone.replace(/[^+0-9]/g, "")}`}>{tr("Call customer ·")} {order.contactPhone}</a>}
      {order.comment && <p className="mb-3 rounded-[12px] bg-surface-2 px-3 py-2 text-[13px] ring-1 ring-inset ring-line">{tr("Note:")} {order.comment}</p>}
      {order.status === "READY" && (
        <p className="mb-3 text-[13px] text-muted">{order.courierId ? tr("Courier assigned, on the way") : tr("Waiting for a courier")}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {next && <Button size="sm" className="flex-1" loading={busy} onClick={onNext}>{next.label}</Button>}
        <Button variant="danger" size="sm" disabled={busy} onClick={onCancel}>
          {order.status === "CREATED" ? tr("Reject") : tr("Cancel")}
        </Button>
      </div>
    </Card>
  );
}

function CancelDialog({ order, busy, onClose, onConfirm, closeRef }: {
  order: Order; busy: boolean; onClose: () => void; onConfirm: (reason: string) => void;
  closeRef: React.MutableRefObject<((force?: boolean) => void) | null>;
}) {
  const [reason, setReason] = useState("");
  return (
    <Overlay kind="modal" title={tr("{{v0}} order #{{v1}}?", { v0: order.status === "CREATED" ? tr("Reject") : tr("Cancel"), v1: shortId(order.id) })}
      subtitle={tr("The customer will see this reason.")} onClose={onClose} busy={busy} closeRef={closeRef}>
      <form className="px-4 pb-6 sm:px-6" onSubmit={(e) => { e.preventDefault(); if (reason.trim()) onConfirm(reason.trim()); }}>
        <Field label={tr("Reason")}>
          <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder={tr("e.g. Out of an ingredient")} />
        </Field>
        <CancelActions busy={busy} disabled={!reason.trim()} />
      </form>
    </Overlay>
  );
}

function CancelActions({ busy, disabled }: { busy: boolean; disabled: boolean }) {
  const close = useOverlayClose();
  return (
    <div className="mt-6 flex justify-end gap-2">
      <Button type="button" variant="ghost" onClick={close} disabled={busy}>{tr("Back")}</Button>
      <Button type="submit" variant="danger" loading={busy} disabled={disabled}>{tr("Confirm")}</Button>
    </div>
  );
}

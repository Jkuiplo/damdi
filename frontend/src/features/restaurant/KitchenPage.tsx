import { useEffect, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { BellRing, ChefHat, Clock } from "lucide-react";
import { restaurantOrders, transition } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Order, OrderStatus } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Spinner } from "../../components/ui";
import { POLL } from "../../config";
import { shortId, shortTime } from "../../lib/format";

// Columns of the live queue. Staff never see prices or totals (the API omits them).
const COLUMNS: { status: OrderStatus; title: string }[] = [
  { status: "CREATED", title: "New" },
  { status: "ACCEPTED", title: "Accepted" },
  { status: "PREPARING", title: "Preparing" },
  { status: "READY", title: "Ready / waiting for courier" },
];

const NEXT: Partial<Record<OrderStatus, { to: OrderStatus; label: string }>> = {
  CREATED: { to: "ACCEPTED", label: "Accept" },
  ACCEPTED: { to: "PREPARING", label: "Start cooking" },
  PREPARING: { to: "READY", label: "Mark ready" },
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
  const newCount = data?.filter((o) => o.status === "CREATED").length ?? 0;
  useNewOrderAlert(newCount);

  const move = useMutation({
    mutationFn: ({ id, to, reason }: { id: string; to: OrderStatus; reason?: string }) => transition(id, to, reason),
    onSuccess: () => {
      setCancelling(null);
      queryClient.invalidateQueries({ queryKey: ["kitchen", restaurantId] });
    },
  });

  if (isLoading) return <Spinner />;
  if (error) return <ErrorBox>{errorMessage(error)}</ErrorBox>;
  const onTheWay = data?.filter((o) => o.status === "PICKED_UP") ?? [];

  return (
    <div>
      <PageHeader
        title="Order queue"
        subtitle={newCount > 0
          ? <span className="flex items-center gap-1.5 font-semibold text-ink"><BellRing className="size-4 text-accent" /> {newCount} new order{newCount > 1 ? "s" : ""} waiting</span>
          : "Updates automatically"}
      />
      {move.error && <div className="mb-4"><ErrorBox>{errorMessage(move.error)}</ErrorBox></div>}
      {data?.length === 0 && <EmptyState icon={<ChefHat />} title="No open orders">New orders appear here automatically.</EmptyState>}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const orders = data?.filter((o) => o.status === col.status) ?? [];
          return (
            <section key={col.status} className="rounded-[var(--radius-card)] bg-white/60 p-3 ring-1 ring-line">
              <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-bold">
                {col.title} <span className="rounded-full bg-white px-2 py-0.5 text-xs ring-1 ring-line">{orders.length}</span>
              </h2>
              <div className="space-y-3">
                {orders.map((o) => (
                  <TicketCard key={o.id} order={o}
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
        <p className="mt-6 text-sm text-ink-muted">
          On the way to customers: {onTheWay.map((o) => `#${shortId(o.id)}`).join(", ")}
        </p>
      )}
      {cancelling && (
        <CancelDialog order={cancelling} busy={move.isPending} onClose={() => setCancelling(null)}
          onConfirm={(reason) => move.mutate({ id: cancelling.id, to: "CANCELLED", reason })} />
      )}
    </div>
  );
}

function TicketCard({ order, busy, onNext, onCancel }: {
  order: Order; busy: boolean; onNext: () => void; onCancel: () => void;
}) {
  const next = NEXT[order.status];
  const readyBy = new Date(new Date(order.createdAt).getTime() + order.prepMinutes * 60_000);
  const late = order.status !== "READY" && readyBy < new Date();
  return (
    <Card label={`Order #${shortId(order.id)}`} className={`p-3 ${order.status === "CREATED" ? "ring-2 ring-accent" : ""}`}>
      <p className="font-mono text-sm font-bold">#{shortId(order.id)}</p>
      <p className={`mt-0.5 flex items-center gap-1 text-xs ${late ? "font-semibold text-danger" : "text-ink-muted"}`}>
        <Clock className="size-3 shrink-0" /> {shortTime(order.createdAt)} · ready by {shortTime(readyBy.toISOString())}{late && " (late)"}
      </p>
      <ul className="my-2 space-y-0.5 text-sm">
        {order.items.map((i) => <li key={i.menuItemId}><b>{i.quantity}×</b> {i.name}</li>)}
      </ul>
      {order.comment && <p className="mb-2 rounded-lg bg-accent-soft px-2 py-1 text-xs">Note: {order.comment}</p>}
      {order.status === "READY" && (
        <p className="mb-2 text-xs text-ink-muted">{order.courierId ? "Courier assigned, on the way" : "Waiting for a courier"}</p>
      )}
      <div className="flex gap-2">
        {next && <Button className="flex-1 py-2" loading={busy} onClick={onNext}>{next.label}</Button>}
        <Button variant="danger" className="py-2" disabled={busy} onClick={onCancel}>
          {order.status === "CREATED" ? "Reject" : "Cancel"}
        </Button>
      </div>
    </Card>
  );
}

function CancelDialog({ order, busy, onClose, onConfirm }: {
  order: Order; busy: boolean; onClose: () => void; onConfirm: (reason: string) => void;
}) {
  const [reason, setReason] = useState("");
  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center bg-ink/40 p-4 sm:items-center" role="dialog" aria-modal>
      <Card className="w-full max-w-md p-5">
        <h2 className="text-lg font-bold">{order.status === "CREATED" ? "Reject" : "Cancel"} order #{shortId(order.id)}?</h2>
        <p className="mb-4 text-sm text-ink-muted">The customer will see this reason.</p>
        <Field label="Reason">
          <Input autoFocus value={reason} onChange={(e) => setReason(e.target.value)} placeholder="e.g. Out of an ingredient" />
        </Field>
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose}>Back</Button>
          <Button variant="danger" loading={busy} disabled={!reason.trim()} onClick={() => onConfirm(reason.trim())}>Confirm</Button>
        </div>
      </Card>
    </div>
  );
}

/** Title flash when new orders arrive, so a busy kitchen notices without watching the screen. */
function useNewOrderAlert(count: number) {
  const prev = useRef(count);
  useEffect(() => {
    if (count > prev.current) {
      const title = document.title;
      document.title = `(${count}) New order!`;
      const t = setTimeout(() => { document.title = title; }, 4000);
      prev.current = count;
      return () => clearTimeout(t);
    }
    prev.current = count;
  }, [count]);
}

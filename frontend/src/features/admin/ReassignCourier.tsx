import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bike } from "lucide-react";
import { useState } from "react";
import { dispatchDetails, listCouriers, reassignCourier } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Order } from "../../api/types";
import { Button, Card, ErrorBox, Field, Input, Select } from "../../components/ui";
import { POLL } from "../../config";
import { dateTime } from "../../lib/format";

const OFFER_STATUS: Record<string, string> = {
  PENDING: "waiting for an answer", ACCEPTED: "accepted", DECLINED: "declined", EXPIRED: "no answer",
  WITHDRAWN: "withdrawn",
};
const RELEASED: Record<string, string> = { GIVEN_BACK: "gave it back", REASSIGNED: "replaced by admin", CANCELLED: "order cancelled" };

/** Admin: whom the order was offered to, its couriers so far, and "give it to this courier". */
export function ReassignCourier({ order }: { order: Order }) {
  const queryClient = useQueryClient();
  const active = ["ACCEPTED", "PREPARING", "READY", "PICKED_UP"].includes(order.status);
  const details = useQuery({ queryKey: ["dispatch", order.id], queryFn: () => dispatchDetails(order.id), refetchInterval: POLL.orders });
  const couriers = useQuery({ queryKey: ["couriers"], queryFn: listCouriers, enabled: active });
  const [courierId, setCourierId] = useState("");
  const [reason, setReason] = useState("");
  const assign = useMutation({
    mutationFn: () => reassignCourier(order.id, courierId, reason.trim()),
    onSuccess: () => {
      setCourierId(""); setReason("");
      for (const key of [["order", order.id], ["dispatch", order.id], ["admin-orders"], ["dispatch-alerts"]]) {
        queryClient.invalidateQueries({ queryKey: key });
      }
    },
  });
  const choices = (couriers.data ?? []).filter((c) => c.active && c.id !== order.courierId);
  const d = details.data;

  return (
    <Card className="p-4 text-sm">
      <h3 className="mb-2 flex items-center gap-1.5 font-bold"><Bike className="size-4" /> Courier</h3>
      {d && d.offers.length > 0 && (
        <>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Offered to</p>
          <ul className="mb-2">
            {d.offers.map((o, i) => (
              <li key={i}>{o.courierName ?? "?"} ({o.distanceKm.toFixed(1)} km): {OFFER_STATUS[o.status] ?? o.status}
                <span className="text-ink-muted">, {dateTime(o.offeredAt)}</span></li>
            ))}
          </ul>
        </>
      )}
      {d && d.couriers.length > 0 && (
        <>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Couriers</p>
          <ul className="mb-2">
            {d.couriers.map((c, i) => (
              <li key={i}>{c.courierName ?? "?"} since {dateTime(c.assignedAt)}
                {c.releaseReason && <span className="text-ink-muted">: {RELEASED[c.releaseReason] ?? c.releaseReason}</span>}</li>
            ))}
          </ul>
        </>
      )}
      {active && (
        <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr]">
          <Field label={order.courierId ? "Give to another courier" : "Give to a courier"}>
            <Select value={courierId} onChange={(e) => setCourierId(e.target.value)}>
              <option value="">Choose…</option>
              {choices.map((c) => <option key={c.id} value={c.id}>{c.name}{c.available ? "" : " (offline)"}</option>)}
            </Select>
          </Field>
          <Field label="Reason">
            <Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder="e.g. courier is stuck" />
          </Field>
        </div>
      )}
      {assign.error && <div className="mt-3"><ErrorBox>{errorMessage(assign.error)}</ErrorBox></div>}
      {active && (
        <Button className="mt-3" disabled={!courierId} loading={assign.isPending} onClick={() => assign.mutate()}>
          Assign courier
        </Button>
      )}
    </Card>
  );
}

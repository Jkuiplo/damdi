import { decimal, tr } from "../../i18n";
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
  PENDING: tr("waiting for an answer"), ACCEPTED: tr("accepted"), DECLINED: tr("declined"), EXPIRED: tr("no answer"),
  WITHDRAWN: tr("withdrawn"),
};
const RELEASED: Record<string, string> = { GIVEN_BACK: tr("gave it back"), REASSIGNED: tr("replaced by admin"), CANCELLED: tr("order cancelled") };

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
    <Card box className="p-4 text-sm">
      <h3 className="mb-4 flex items-center gap-2 font-semibold"><Bike className="size-4" aria-hidden /> {tr("Courier")}</h3>
      {d && d.offers.length > 0 && (
        <>
          <p className="eyebrow mb-2">{tr("Offered to")}</p>
          <ul className="mb-4 space-y-1">
            {d.offers.map((o, i) => (
              <li key={i}>{o.courierName ?? "?"} ({decimal(o.distanceKm)} {tr("km):")} {OFFER_STATUS[o.status] ?? o.status}
                <span className="num text-muted">, {dateTime(o.offeredAt)}</span></li>
            ))}
          </ul>
        </>
      )}
      {d && d.couriers.length > 0 && (
        <>
          <p className="eyebrow mb-2">{tr("Couriers")}</p>
          <ul className="mb-4 space-y-1">
            {d.couriers.map((c, i) => (
              <li key={i}>{c.courierName ?? "?"} {tr("since")} {dateTime(c.assignedAt)}
                {c.releaseReason && <span className="text-muted">: {RELEASED[c.releaseReason] ?? c.releaseReason}</span>}</li>
            ))}
          </ul>
        </>
      )}
      {active && (
        <div className="mt-4 grid gap-4 sm:grid-cols-[1fr_1fr]">
          <Field label={order.courierId ? tr("Give to another courier") : tr("Give to a courier")}>
            <Select value={courierId} onChange={(e) => setCourierId(e.target.value)}>
              <option value="">{tr("Choose…")}</option>
              {choices.map((c) => <option key={c.id} value={c.id}>{c.name}{c.available ? "" : tr(" (offline)")}</option>)}
            </Select>
          </Field>
          <Field label={tr("Reason")}>
            <Input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} placeholder={tr("e.g. courier is stuck")} />
          </Field>
        </div>
      )}
      {assign.error && <div className="mt-4"><ErrorBox>{errorMessage(assign.error)}</ErrorBox></div>}
      {active && (
        <Button className="mt-4" disabled={!courierId} loading={assign.isPending} onClick={() => assign.mutate()}>
          {tr("Assign courier")}
        </Button>
      )}
    </Card>
  );
}

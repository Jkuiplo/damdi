import { tr } from "../../i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listCouriers, setCourierActive } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { Button, Card, ErrorBox, PageHeader, Pill, Spinner } from "../../components/ui";
import { POLL } from "../../config";
import { dateTime } from "../../lib/format";

export function AdminCouriersPage() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ["couriers"], queryFn: listCouriers, refetchInterval: POLL.orders });
  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => setCourierActive(id, active),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["couriers"] }),
  });
  return (
    <div>
      <PageHeader title={tr("Couriers")} subtitle={tr("Add new couriers on the Users page (role: courier).")} />
      {toggle.error && <div className="mb-4"><ErrorBox>{errorMessage(toggle.error)}</ErrorBox></div>}
      {list.isLoading && <Spinner />}
      <Card className="overflow-x-auto p-2">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="text-left">
            <tr>{[tr("Person name"), tr("Vehicle"), tr("Status"), tr("Last position"), ""].map((h) => <th key={h} className="eyebrow px-4 py-3">{h}</th>)}</tr>
          </thead>
          <tbody>
            {list.data?.map((c) => (
              <tr key={c.id} className="row-hover border-t border-line-soft">
                <td className="px-4 py-3 font-semibold">{c.name}</td>
                <td className="px-4 py-3 text-muted">{tr(c.vehicle.toLowerCase())}</td>
                <td className="px-4 py-3">
                  {!c.active ? <Pill tone="danger">{tr("Deactivated")}</Pill> : c.available ? <Pill tone="online">{tr("Online")}</Pill> : <Pill>{tr("Offline")}</Pill>}
                </td>
                <td className="num px-4 py-3 text-muted">{c.location ? dateTime(c.location.updatedAt) : tr("never")}</td>
                <td className="px-4 py-2 text-right">
                  <Button variant={c.active ? "danger" : "secondary"} size="sm"
                    onClick={() => toggle.mutate({ id: c.id, active: !c.active })}>
                    {c.active ? tr("Deactivate") : tr("Activate")}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}

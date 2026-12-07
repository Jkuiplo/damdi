import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { listCouriers, setCourierActive } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { Button, Card, ErrorBox, PageHeader, Spinner } from "../../components/ui";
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
      <PageHeader title="Couriers" subtitle="Add new couriers on the Users page (role: courier)." />
      {toggle.error && <ErrorBox>{errorMessage(toggle.error)}</ErrorBox>}
      {list.isLoading && <Spinner />}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="border-b border-line text-left text-xs text-ink-muted">
            <tr>{["Name", "Vehicle", "Status", "Last position", ""].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {list.data?.map((c) => (
              <tr key={c.id}>
                <td className="px-4 py-3 font-semibold">{c.name}</td>
                <td className="px-4 py-3 text-ink-muted">{c.vehicle.toLowerCase()}</td>
                <td className="px-4 py-3">{!c.active ? "Deactivated" : c.available ? "Online" : "Offline"}</td>
                <td className="px-4 py-3 text-ink-muted">{c.location ? dateTime(c.location.updatedAt) : "never"}</td>
                <td className="px-4 py-3 text-right">
                  <Button variant={c.active ? "danger" : "secondary"} className="py-1.5"
                    onClick={() => toggle.mutate({ id: c.id, active: !c.active })}>
                    {c.active ? "Deactivate" : "Activate"}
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

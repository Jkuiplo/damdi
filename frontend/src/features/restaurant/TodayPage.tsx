import { ChartCard, DailyBars } from "../../components/charts";
import { PageHeader, Spinner } from "../../components/ui";
import { useAuth } from "../../auth/AuthContext";
import { TodayTiles, useKitchenToday } from "./TodayTiles";

const hourLabel = (h: string) => `${h.padStart(2, "0")}:00`;

/** Staff dashboard: today's numbers and when the orders came in. */
export function TodayPage() {
  const { user } = useAuth();
  const restaurantId = user!.restaurantId!;
  const { data } = useKitchenToday(restaurantId);
  if (!data) return <Spinner />;
  const rows = data.byHour.map((orders, hour) => ({ hour: String(hour), orders }));
  const q = data.inQueue;

  return (
    <div>
      <PageHeader title="Today" subtitle={`${data.date} · updates automatically`} />
      <TodayTiles restaurantId={restaurantId} />
      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <ChartCard title="Orders by hour" subtitle="Orders placed today" rows={rows.filter((r) => r.orders > 0)}
          columns={[{ header: "Hour", cell: (r) => hourLabel(r.hour) }, { header: "Orders", cell: (r) => r.orders, align: "right" }]}>
          <DailyBars data={rows} x="hour" y="orders" format={(v) => `${v} orders`} axisFormat={String} tickFormat={hourLabel} />
        </ChartCard>
        <section className="rounded-[var(--radius-card)] border border-line bg-white p-4 text-sm">
          <h3 className="mb-2 font-bold">In the queue now</h3>
          <dl className="space-y-1">
            {([["New", q.CREATED], ["Accepted", q.ACCEPTED], ["Preparing", q.PREPARING], ["Ready, waiting for a courier", q.READY]] as const)
              .map(([label, n]) => (
                <div key={label} className="flex justify-between"><dt className="text-ink-muted">{label}</dt><dd className="font-semibold tabular-nums">{n}</dd></div>
              ))}
          </dl>
        </section>
      </div>
    </div>
  );
}

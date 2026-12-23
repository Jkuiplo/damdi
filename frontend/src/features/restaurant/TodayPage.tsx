import { tr } from "../../i18n";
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
      <PageHeader title={tr("Today")} subtitle={tr("{{v0}} · updates automatically", { v0: data.date })} />
      <TodayTiles restaurantId={restaurantId} />
      <div className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
        <ChartCard title={tr("Orders by hour")} subtitle={tr("Orders placed today")} rows={rows.filter((r) => r.orders > 0)}
          columns={[{ header: tr("Hour"), cell: (r) => hourLabel(r.hour) }, { header: tr("Orders"), cell: (r) => r.orders, align: "right" }]}>
          <DailyBars data={rows} x="hour" y="orders" format={(v) => tr("{{v0}} orders", { v0: v })} axisFormat={String} tickFormat={hourLabel} />
        </ChartCard>
        <section className="card card-pad text-[15px]">
          <h3 className="h3 mb-4">{tr("In the queue now")}</h3>
          <dl className="divide-y divide-line-soft">
            {([[tr("New"), q.CREATED], [tr("Accepted"), q.ACCEPTED], [tr("Preparing"), q.PREPARING], [tr("Ready, waiting for a courier"), q.READY]] as const)
              .map(([label, n]) => (
                <div key={label} className="flex justify-between gap-4 py-3"><dt className="text-muted">{label}</dt><dd className="num text-base font-semibold">{n}</dd></div>
              ))}
          </dl>
        </section>
      </div>
    </div>
  );
}

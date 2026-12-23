import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { courierAnalytics } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { ChartCard, DailyBars, KpiTile, RangePicker } from "../../components/charts";
import { ErrorBox, Spinner } from "../../components/ui";
import { tr } from "../../i18n";
import { money, shortDate } from "../../lib/format";

export function CourierStats({ courierId }: { courierId: string }) {
  const [days, setDays] = useState(7);
  const { data, error, isLoading } = useQuery({
    queryKey: ["courier-stats", courierId, days],
    queryFn: () => courierAnalytics(days),
    refetchInterval: 30_000,
  });
  const today = data?.daily.at(-1);
  return (
    <section id="courier-stats" className="mb-10 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="h2">{tr("Estimated earnings")}</h2>
        <RangePicker days={days} onChange={setDays} />
      </div>
      <p className="text-sm text-muted">{tr("New deliveries: ₸500 + ₸100 per km in a straight line.")}</p>
      {isLoading && <Spinner />}
      {error && <ErrorBox>{errorMessage(error)}</ErrorBox>}
      {data && today && <>
        <div className="grid gap-3 min-[420px]:grid-cols-2">
          <KpiTile label={tr("Today")} value={money(today.earningsMinor)} hint={tr("{{v0}} delivered", { v0: today.delivered })} />
          <KpiTile label={tr("Period total")} value={money(data.earningsMinor)} hint={shortDate(data.from) + " – " + shortDate(data.to)} />
          <KpiTile label={tr("Delivered orders")} value={String(data.delivered)} />
          <KpiTile label={tr("Average per delivery")} value={money(data.averageMinor)} />
        </div>
        <ChartCard title={tr("Earnings by day")} rows={data.daily} columns={[
          { header: tr("Day"), cell: row => shortDate(row.day) },
          { header: tr("Delivered"), cell: row => row.delivered, align: "right" },
          { header: tr("Earnings"), cell: row => money(row.earningsMinor), align: "right" },
        ]}>
          <DailyBars data={data.daily} x="day" y="earningsMinor" format={money} tickFormat={shortDate} />
        </ChartCard>
        <ChartCard title={tr("Deliveries by day")} rows={data.daily} columns={[
          { header: tr("Day"), cell: row => shortDate(row.day) },
          { header: tr("Delivered"), cell: row => row.delivered, align: "right" },
        ]}>
          <DailyBars data={data.daily} x="day" y="delivered" format={String} tickFormat={shortDate} />
        </ChartCard>
      </>}
    </section>
  );
}

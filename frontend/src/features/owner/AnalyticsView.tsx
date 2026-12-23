import { tr } from "../../i18n";
import type { Analytics } from "../../api/types";
import { ChartCard, DailyBars, KpiTile, RankedBars } from "../../components/charts";
import { money, shortDate } from "../../lib/format";

const compactMoney = (minor: number) =>
  minor >= 100_000_00 ? tr("{{v0}}k ₸", { v0: Math.round(minor / 100 / 1000) }) : money(minor);

/** KPI row + charts, shared by the owner (one restaurant) and admin (platform) dashboards. */
export function AnalyticsView({ data, platform = false }: { data: Analytics; platform?: boolean }) {
  const cancelRate = data.ordersTotal ? Math.round((data.ordersCancelled / data.ordersTotal) * 100) : 0;
  return (
    <div className="space-y-8">
      <div className="grid grid-cols-2 gap-x-6 gap-y-3 lg:grid-cols-4">
        <KpiTile label={platform ? tr("Food revenue (GMV)") : tr("Revenue")} value={money(data.revenueMinor)} hint={tr("Delivered orders")} />
        <KpiTile label={tr("Orders")} value={String(data.ordersTotal)} hint={tr("{{v0}} delivered", { v0: data.ordersDelivered })} />
        <KpiTile label={tr("Average order")} value={money(data.averageOrderValueMinor)} hint={tr("Food only, per delivered order")} />
        {platform
          ? <KpiTile label={tr("Delivery fees")} value={money(data.deliveryFeesMinor)} hint={tr("{{v0}}% cancelled", { v0: cancelRate })} />
          : <KpiTile label={tr("Cancelled")} value={`${cancelRate}%`} hint={tr("{{v0}} orders", { v0: data.ordersCancelled })} />}
      </div>
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <ChartCard title={tr("Revenue by day")} subtitle={tr("Delivered orders, ₸")} rows={data.daily}
          columns={[
            { header: tr("Day"), cell: (r) => shortDate(r.day) },
            { header: tr("Revenue"), cell: (r) => money(r.revenueMinor), align: "right" },
          ]}>
          <DailyBars data={data.daily} x="day" y="revenueMinor" format={money} axisFormat={compactMoney} tickFormat={shortDate} />
        </ChartCard>
        <ChartCard title={tr("Orders by day")} subtitle={tr("All orders placed")} rows={data.daily}
          columns={[
            { header: tr("Day"), cell: (r) => shortDate(r.day) },
            { header: tr("Orders"), cell: (r) => r.orders, align: "right" },
            { header: tr("Delivered"), cell: (r) => r.delivered, align: "right" },
          ]}>
          <DailyBars data={data.daily} x="day" y="orders" format={(v) => tr("{{v0}} orders", { v0: v })} axisFormat={String} tickFormat={shortDate} />
        </ChartCard>
      </div>
      <div className="grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <ChartCard title={tr("Top items")} subtitle={tr("By quantity sold")} rows={data.topItems}
          columns={[
            { header: tr("Item"), cell: (r) => r.name },
            { header: tr("Sold"), cell: (r) => r.quantity, align: "right" },
            { header: tr("Revenue"), cell: (r) => money(r.revenueMinor), align: "right" },
          ]}>
          {data.topItems.length === 0
            ? <p className="py-8 text-center text-sm text-muted">{tr("No delivered orders in this period.")}</p>
            : <RankedBars rows={data.topItems.map((i) => ({ label: i.name, value: i.quantity, display: tr("{{v0}} sold", { v0: i.quantity }) }))} />}
        </ChartCard>
        {platform && (
          <ChartCard title={tr("Revenue by restaurant")} subtitle={tr("Delivered orders")} rows={data.restaurants}
            columns={[
              { header: tr("Restaurant"), cell: (r) => r.name },
              { header: tr("Orders"), cell: (r) => r.orders, align: "right" },
              { header: tr("Revenue"), cell: (r) => money(r.revenueMinor), align: "right" },
            ]}>
            <RankedBars rows={data.restaurants.map((r) => ({ label: r.name, value: r.revenueMinor, display: money(r.revenueMinor) }))} />
          </ChartCard>
        )}
      </div>
    </div>
  );
}

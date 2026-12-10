import type { Analytics } from "../../api/types";
import { ChartCard, DailyBars, KpiTile, RankedBars } from "../../components/charts";
import { money, shortDate } from "../../lib/format";

const compactMoney = (minor: number) =>
  minor >= 100_000_00 ? `${Math.round(minor / 100 / 1000)}k ₸` : money(minor);

/** KPI row + charts, shared by the owner (one restaurant) and admin (platform) dashboards. */
export function AnalyticsView({ data, platform = false }: { data: Analytics; platform?: boolean }) {
  const cancelRate = data.ordersTotal ? Math.round((data.ordersCancelled / data.ordersTotal) * 100) : 0;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4">
        <KpiTile label={platform ? "Food revenue (GMV)" : "Revenue"} value={money(data.revenueMinor)} hint="Delivered orders" />
        <KpiTile label="Orders" value={String(data.ordersTotal)} hint={`${data.ordersDelivered} delivered`} />
        <KpiTile label="Average order" value={money(data.averageOrderValueMinor)} hint="Food only, per delivered order" />
        {platform
          ? <KpiTile label="Delivery fees" value={money(data.deliveryFeesMinor)} hint={`${cancelRate}% cancelled`} />
          : <KpiTile label="Cancelled" value={`${cancelRate}%`} hint={`${data.ordersCancelled} orders`} />}
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard title="Revenue by day" subtitle="Delivered orders, ₸" rows={data.daily}
          columns={[
            { header: "Day", cell: (r) => shortDate(r.day) },
            { header: "Revenue", cell: (r) => money(r.revenueMinor), align: "right" },
          ]}>
          <DailyBars data={data.daily} x="day" y="revenueMinor" format={money} axisFormat={compactMoney} tickFormat={shortDate} />
        </ChartCard>
        <ChartCard title="Orders by day" subtitle="All orders placed" rows={data.daily}
          columns={[
            { header: "Day", cell: (r) => shortDate(r.day) },
            { header: "Orders", cell: (r) => r.orders, align: "right" },
            { header: "Delivered", cell: (r) => r.delivered, align: "right" },
          ]}>
          <DailyBars data={data.daily} x="day" y="orders" format={(v) => `${v} orders`} axisFormat={String} tickFormat={shortDate} />
        </ChartCard>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <ChartCard title="Top items" subtitle="By quantity sold" rows={data.topItems}
          columns={[
            { header: "Item", cell: (r) => r.name },
            { header: "Sold", cell: (r) => r.quantity, align: "right" },
            { header: "Revenue", cell: (r) => money(r.revenueMinor), align: "right" },
          ]}>
          {data.topItems.length === 0
            ? <p className="py-8 text-center text-sm text-muted">No delivered orders in this period.</p>
            : <RankedBars rows={data.topItems.map((i) => ({ label: i.name, value: i.quantity, display: `${i.quantity} sold` }))} />}
        </ChartCard>
        {platform && (
          <ChartCard title="Revenue by restaurant" subtitle="Delivered orders" rows={data.restaurants}
            columns={[
              { header: "Restaurant", cell: (r) => r.name },
              { header: "Orders", cell: (r) => r.orders, align: "right" },
              { header: "Revenue", cell: (r) => money(r.revenueMinor), align: "right" },
            ]}>
            <RankedBars rows={data.restaurants.map((r) => ({ label: r.name, value: r.revenueMinor, display: money(r.revenueMinor) }))} />
          </ChartCard>
        )}
      </div>
    </div>
  );
}

import { tr } from "../../i18n";
import { useQuery } from "@tanstack/react-query";
import { kitchenToday } from "../../api/endpoints";
import { KpiTile } from "../../components/charts";
import { POLL } from "../../config";

const mins = (v: number | null) => (v == null ? "–" : tr("{{v0}} min", { v0: v }));

/** The kitchen's day in four numbers (no money: staff never see it). */
export function useKitchenToday(restaurantId: string) {
  return useQuery({ queryKey: ["kitchen-today", restaurantId], queryFn: () => kitchenToday(restaurantId), refetchInterval: POLL.orders });
}

export function TodayTiles({ restaurantId }: { restaurantId: string }) {
  const { data } = useKitchenToday(restaurantId);
  if (!data) return null;
  return (
    <div className="mb-8 grid grid-cols-2 gap-x-6 gap-y-3 lg:grid-cols-4" aria-label={tr("Today")}>
      <KpiTile label={tr("Orders today")} value={String(data.ordersToday)}
        hint={tr("{{v0}} ready, {{v1}} cancelled", { v0: data.readyToday, v1: data.cancelledToday })} />
      <KpiTile label={tr("Avg preparation")} value={mins(data.avgPrepMinutes)}
        hint={tr("Accept → Ready · 7 days: {{v0}}", { v0: mins(data.avgPrepMinutes7Days) })} />
      <KpiTile label={tr("On time")} value={data.onTimePercent == null ? "–" : `${data.onTimePercent}%`}
        hint={tr("Ready within the promised minutes")} />
      <KpiTile label={tr("Late now")} value={String(data.lateNow)} hint={tr("Not ready, past the ready-by time")}
        tone={data.lateNow > 0 ? "danger" : undefined} />
    </div>
  );
}

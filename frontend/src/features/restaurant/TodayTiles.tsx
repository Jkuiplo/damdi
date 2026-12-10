import { useQuery } from "@tanstack/react-query";
import { kitchenToday } from "../../api/endpoints";
import { KpiTile } from "../../components/charts";
import { POLL } from "../../config";

const mins = (v: number | null) => (v == null ? "–" : `${v} min`);

/** The kitchen's day in four numbers (no money: staff never see it). */
export function useKitchenToday(restaurantId: string) {
  return useQuery({ queryKey: ["kitchen-today", restaurantId], queryFn: () => kitchenToday(restaurantId), refetchInterval: POLL.orders });
}

export function TodayTiles({ restaurantId }: { restaurantId: string }) {
  const { data } = useKitchenToday(restaurantId);
  if (!data) return null;
  return (
    <div className="mb-8 grid grid-cols-2 gap-3 sm:gap-6 lg:grid-cols-4" aria-label="Today">
      <KpiTile label="Orders today" value={String(data.ordersToday)}
        hint={`${data.readyToday} ready, ${data.cancelledToday} cancelled`} />
      <KpiTile label="Avg preparation" value={mins(data.avgPrepMinutes)}
        hint={`Accept → Ready · 7 days: ${mins(data.avgPrepMinutes7Days)}`} />
      <KpiTile label="On time" value={data.onTimePercent == null ? "–" : `${data.onTimePercent}%`}
        hint="Ready within the promised minutes" />
      <KpiTile label="Late now" value={String(data.lateNow)} hint="Not ready, past the ready-by time"
        tone={data.lateNow > 0 ? "danger" : undefined} />
    </div>
  );
}

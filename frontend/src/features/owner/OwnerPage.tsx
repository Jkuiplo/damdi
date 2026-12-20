import { tr } from "../../i18n";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { getMenu, restaurantAnalytics } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { RangePicker, rangeFor } from "../../components/charts";
import { ErrorBox, PageHeader, Spinner } from "../../components/ui";
import { AnalyticsView } from "./AnalyticsView";

/** Restaurant owner: read-only analytics for their own restaurant (scoped by the backend). */
export function OwnerPage() {
  const { user } = useAuth();
  const restaurantId = user!.restaurantId!;
  const [days, setDays] = useState(30);
  const [from, to] = rangeFor(days);
  const restaurant = useQuery({ queryKey: ["menu", restaurantId], queryFn: () => getMenu(restaurantId, true) });
  const stats = useQuery({
    queryKey: ["analytics", restaurantId, from, to],
    queryFn: () => restaurantAnalytics(restaurantId, from, to),
    placeholderData: (prev) => prev,
  });

  return (
    <div>
      <PageHeader title={restaurant.data?.restaurant.name ?? tr("Analytics")} subtitle={tr("Performance of your restaurant")}
        actions={<RangePicker days={days} onChange={setDays} />} />
      {stats.isLoading && <Spinner />}
      {stats.error && <ErrorBox>{errorMessage(stats.error)}</ErrorBox>}
      {stats.data && <AnalyticsView data={stats.data} />}
    </div>
  );
}

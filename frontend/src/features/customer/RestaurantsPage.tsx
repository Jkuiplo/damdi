import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, UtensilsCrossed } from "lucide-react";
import { listRestaurants, ordersToRate } from "../../api/endpoints";
import { useAuth } from "../../auth/AuthContext";
import { dismissedOrders, dismissOrder, orderToAsk } from "../../lib/ratings";
import { RateFood } from "./RateFood";
import { RestaurantCard } from "../../components/RestaurantCard";
import { EmptyState, ErrorBox, Input, PageHeader, Spinner } from "../../components/ui";
import { runtimeConfig } from "../../lib/runtimeConfig";

export function RestaurantsPage() {
  const [q, setQ] = useState("");
  const query = useDeferredValue(q.trim()); // don't refetch on every keystroke while typing fast
  const { data, isLoading, error } = useQuery({ queryKey: ["restaurants", query], queryFn: () => listRestaurants(query) });
  const cuisines = [...new Set((data ?? []).map((r) => r.cuisine))];
  // "How was the food?" for the newest delivered order not rated or dismissed yet (customers only:
  // this page is also the guests' landing page).
  const { user } = useAuth();
  const toRate = useQuery({ queryKey: ["to-rate"], queryFn: ordersToRate, enabled: user?.role === "CUSTOMER" });
  const [dismissed, setDismissed] = useState(dismissedOrders);
  const ask = orderToAsk(toRate.data, dismissed);

  return (
    <div>
      <PageHeader title="What would you like to eat?" subtitle={`Restaurants delivering in ${runtimeConfig().city} right now`} />
      {ask && (
        <div className="mb-5">
          <RateFood key={ask.orderId} ratings={ask}
            onNotNow={() => { dismissOrder(ask.orderId); setDismissed(dismissedOrders()); }} />
        </div>
      )}
      <div className="relative mb-4">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-muted" />
        <Input placeholder="Search restaurants or cuisines" value={q} onChange={(e) => setQ(e.target.value)}
          className="pl-9" aria-label="Search restaurants" />
      </div>
      {cuisines.length > 1 && (
        <div className="mb-5 flex gap-2 overflow-x-auto pb-1">
          {cuisines.map((c) => (
            <button key={c} onClick={() => setQ(c)}
              className="shrink-0 rounded-full border border-line bg-white px-3 py-1.5 text-sm hover:border-primary">
              {c}
            </button>
          ))}
        </div>
      )}
      {isLoading && <Spinner />}
      {error && <ErrorBox>Could not load restaurants.</ErrorBox>}
      {data && data.length === 0 && (
        <EmptyState icon={<UtensilsCrossed />} title="Nothing found">Try another search.</EmptyState>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {/* open ones first; sort is stable, so the server's order stays within each group */}
        {data && [...data].sort((a, b) => Number(b.openNow) - Number(a.openNow)).map((r) => <RestaurantCard key={r.id} r={r} />)}
      </div>
    </div>
  );
}

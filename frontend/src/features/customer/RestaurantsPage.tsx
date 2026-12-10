import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, UtensilsCrossed } from "lucide-react";
import { listRestaurants, ordersToRate } from "../../api/endpoints";
import { useAuth } from "../../auth/AuthContext";
import { dismissedOrders, dismissOrder, orderToAsk } from "../../lib/ratings";
import { RateFood } from "./RateFood";
import { RESTAURANT_GRID, RestaurantCard } from "../../components/RestaurantCard";
import { Chip, EmptyState, ErrorBox, PageHeader, Spinner } from "../../components/ui";
import { runtimeConfig } from "../../lib/runtimeConfig";

export function RestaurantsPage() {
  const [q, setQ] = useState("");
  const query = useDeferredValue(q.trim()); // don't refetch on every keystroke while typing fast
  const { data, isLoading, error } = useQuery({ queryKey: ["restaurants", query], queryFn: () => listRestaurants(query) });
  // the cuisine chips come from the whole list (same request and cache as an empty search),
  // so they stay in place while one of them filters the results
  const all = useQuery({ queryKey: ["restaurants", ""], queryFn: () => listRestaurants() });
  const cuisines = [...new Set((all.data ?? data ?? []).map((r) => r.cuisine))];
  // "How was the food?" for the newest delivered order not rated or dismissed yet (customers only:
  // this page is also the guests' landing page).
  const { user } = useAuth();
  const toRate = useQuery({ queryKey: ["to-rate"], queryFn: ordersToRate, enabled: user?.role === "CUSTOMER" });
  const [dismissed, setDismissed] = useState(dismissedOrders);
  const ask = orderToAsk(toRate.data, dismissed);
  const active = q.trim().toLowerCase();

  return (
    <div>
      <PageHeader title="What would you like to eat?" subtitle={`Restaurants delivering in ${runtimeConfig().city} right now`} />
      {ask && (
        <div className="mb-8">
          <RateFood key={ask.orderId} ratings={ask}
            onNotNow={() => { dismissOrder(ask.orderId); setDismissed(dismissedOrders()); }} />
        </div>
      )}
      <div className="relative mb-4 max-w-xl">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
        <input type="search" placeholder="Search restaurants or cuisines" value={q} onChange={(e) => setQ(e.target.value)}
          className="field rounded-full! pl-12 shadow-[var(--shadow-sm)]" aria-label="Search restaurants" />
      </div>
      <div className="mb-8 flex items-center gap-4">
        {cuisines.length > 1 ? (
          <div className="-mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:px-0" role="group" aria-label="Cuisines">
            <Chip selected={active === ""} aria-pressed={active === ""} onClick={() => setQ("")}>All</Chip>
            {cuisines.map((c) => (
              <Chip key={c} selected={active === c.toLowerCase()} aria-pressed={active === c.toLowerCase()} onClick={() => setQ(c)}>
                {c}
              </Chip>
            ))}
          </div>
        ) : <div className="flex-1" />}
        {data && (
          <p className="num hidden shrink-0 text-sm text-muted sm:block" aria-live="polite">
            {data.length} {data.length === 1 ? "place" : "places"}
          </p>
        )}
      </div>
      {isLoading && <Spinner />}
      {error && <ErrorBox>Could not load restaurants.</ErrorBox>}
      {data && data.length === 0 && (
        <EmptyState icon={<UtensilsCrossed />} title="Nothing found">Try another search.</EmptyState>
      )}
      <div className={RESTAURANT_GRID}>
        {/* open ones first; sort is stable, so the server's order stays within each group */}
        {data && [...data].sort((a, b) => Number(b.openNow) - Number(a.openNow))
          .map((r, i) => <RestaurantCard key={r.id} r={r} index={i} />)}
      </div>
    </div>
  );
}

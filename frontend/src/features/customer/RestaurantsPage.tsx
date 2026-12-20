import { cuisineLabel } from "../../lib/cuisine";
import { cityName, tr } from "../../i18n";
import { useDeferredValue, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, UtensilsCrossed } from "lucide-react";
import { listRestaurants, ordersToRate } from "../../api/endpoints";
import { useAuth } from "../../auth/AuthContext";
import { dismissedOrders, dismissOrder, orderToAsk } from "../../lib/ratings";
import { RateFood } from "./RateFood";
import { RESTAURANT_GRID, RestaurantCard } from "../../components/RestaurantCard";
import { Chip, EmptyState, ErrorBox, PageHeader, Spinner } from "../../components/ui";

export function RestaurantsPage() {
  const [q, setQ] = useState("");
  const query = useDeferredValue(q.trim()); // don't refetch on every keystroke while typing fast
  const { data: results, isLoading, error } = useQuery({ queryKey: ["restaurants", query], queryFn: () => listRestaurants(query) });
  // the cuisine chips come from the whole list (same request and cache as an empty search),
  // so they stay in place while one of them filters the results
  const all = useQuery({ queryKey: ["restaurants", ""], queryFn: () => listRestaurants() });
  const catalogue = all.data ?? results ?? [];
  const cuisines = [...new Set(catalogue.map(r => cuisineLabel(r.cuisine)))];
  const active = q.trim().toLowerCase();
  const search = query.toLowerCase();
  // The API searches source text. Include matches on the labels customers actually see.
  const matches = new Set(results?.map(r => r.id));
  const data = query && all.data && results
    ? all.data.filter(r => matches.has(r.id)
        || cuisineLabel(r.cuisine).toLowerCase().includes(search)
        || r.name.toLowerCase().includes(search))
    : results;
  // "How was the food?" for the newest delivered order not rated or dismissed yet (customers only:
  // this page is also the guests' landing page).
  const { user } = useAuth();
  const toRate = useQuery({ queryKey: ["to-rate"], queryFn: ordersToRate, enabled: user?.role === "CUSTOMER" });
  const [dismissed, setDismissed] = useState(dismissedOrders);
  const ask = orderToAsk(toRate.data, dismissed);

  return (
    <div>
      <PageHeader title={tr("What would you like to eat?")} subtitle={tr("Restaurants delivering in {{v0}} right now", { v0: cityName() })} />
      {ask && (
        <div className="mb-8">
          <RateFood key={ask.orderId} ratings={ask}
            onNotNow={() => { dismissOrder(ask.orderId); setDismissed(dismissedOrders()); }} />
        </div>
      )}
      <div className="relative mb-4 max-w-xl">
        <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted" aria-hidden />
        <input type="search" placeholder={tr("Search restaurants or cuisines")} value={q} onChange={(e) => setQ(e.target.value)}
          className="field rounded-full! pl-12 shadow-[var(--shadow-sm)]" aria-label={tr("Search restaurants")} />
      </div>
      <div className="mb-8 flex items-center gap-4">
        {cuisines.length > 1 ? (
          <div className="-mx-4 flex min-w-0 flex-1 gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:px-0" role="group" aria-label={tr("Cuisines")}>
            <Chip selected={active === ""} aria-pressed={active === ""} onClick={() => setQ("")}>{tr("All")}</Chip>
            {cuisines.map((c) => (
              <Chip key={c} selected={active === c.toLowerCase()} aria-pressed={active === c.toLowerCase()} onClick={() => setQ(c)}>
                {c}
              </Chip>
            ))}
          </div>
        ) : <div className="flex-1" />}
        {data && (
          <p className="num hidden shrink-0 text-sm text-muted sm:block" aria-live="polite">
            {data.length} {data.length === 1 ? tr("place") : tr("places")}
          </p>
        )}
      </div>
      {isLoading && <Spinner />}
      {error && <ErrorBox>{tr("Could not load restaurants.")}</ErrorBox>}
      {data && data.length === 0 && (
        <EmptyState icon={<UtensilsCrossed />} title={tr("Nothing found")}>{tr("Try another search.")}</EmptyState>
      )}
      <div className={RESTAURANT_GRID}>
        {/* open ones first; sort is stable, so the server's order stays within each group */}
        {data && [...data].sort((a, b) => Number(b.openNow) - Number(a.openNow))
          .map((r, i) => <RestaurantCard key={r.id} r={r} index={i} />)}
      </div>
    </div>
  );
}

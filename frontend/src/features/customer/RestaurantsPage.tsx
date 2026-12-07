import { useDeferredValue, useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Clock, Search, UtensilsCrossed } from "lucide-react";
import { listRestaurants } from "../../api/endpoints";
import { EmptyState, ErrorBox, Input, Monogram, PageHeader, Spinner } from "../../components/ui";

export function RestaurantsPage() {
  const [q, setQ] = useState("");
  const query = useDeferredValue(q.trim()); // don't refetch on every keystroke while typing fast
  const { data, isLoading, error } = useQuery({ queryKey: ["restaurants", query], queryFn: () => listRestaurants(query) });
  const cuisines = [...new Set((data ?? []).map((r) => r.cuisine))];

  return (
    <div>
      <PageHeader title="What would you like to eat?" subtitle="Restaurants delivering in Almaty right now" />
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
        {data?.map((r) => (
          <Link key={r.id} to={`/restaurants/${r.id}`}
            className="group overflow-hidden rounded-[var(--radius-card)] border border-line bg-white transition hover:-translate-y-0.5 hover:shadow-lg">
            <Monogram text={r.name} className="h-32 text-4xl" />
            <div className="p-4">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-bold group-hover:text-primary-dark">{r.name}</h2>
                <span className="flex shrink-0 items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-semibold">
                  <Clock className="size-3" /> {r.avgPrepMinutes + 15}–{r.avgPrepMinutes + 30} min
                </span>
              </div>
              <p className="mt-1 text-sm text-ink-muted">{r.cuisine} · {r.description}</p>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}

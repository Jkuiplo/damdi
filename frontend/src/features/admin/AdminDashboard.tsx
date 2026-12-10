import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Marker } from "react-map-gl/maplibre";
import { ArrowUpRight, Bike, Store } from "lucide-react";
import { activeCounts, listCouriers, listRestaurants, platformAnalytics } from "../../api/endpoints";
import type { OrderStatus } from "../../api/types";
import { RangePicker, rangeFor } from "../../components/charts";
import { statusLabel } from "../../components/StatusBadge";
import { Card, PageHeader, Pill, Spinner } from "../../components/ui";
import { POLL } from "../../config";
import { BaseMap } from "../../map/BaseMap";
import { AnalyticsView } from "../owner/AnalyticsView";

const PIPELINE: OrderStatus[] = ["CREATED", "ACCEPTED", "PREPARING", "READY", "PICKED_UP"];

export function AdminDashboard() {
  const [days, setDays] = useState(30);
  const [from, to] = rangeFor(days);
  const counts = useQuery({ queryKey: ["active-counts"], queryFn: activeCounts, refetchInterval: POLL.orders });
  const couriers = useQuery({ queryKey: ["couriers"], queryFn: listCouriers, refetchInterval: POLL.orders });
  const restaurants = useQuery({ queryKey: ["restaurants-all"], queryFn: () => listRestaurants("", true) });
  const stats = useQuery({
    queryKey: ["platform", from, to], queryFn: () => platformAnalytics(from, to), placeholderData: (p) => p,
  });
  const online = couriers.data?.filter((c) => c.available && c.active) ?? [];
  const openTotal = Object.values(counts.data ?? {}).reduce((a, b) => a + b, 0);

  return (
    <div className="space-y-12">
      <PageHeader title="Platform overview" subtitle="Live operations and performance" />

      <section>
        <h2 className="eyebrow num -mt-6 mb-4 flex items-center gap-2">
          <span className="online-dot" aria-hidden />
          Live now · {openTotal} open order{openTotal === 1 ? "" : "s"} · {online.length} courier{online.length === 1 ? "" : "s"} online
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-6 lg:grid-cols-5">
          {PIPELINE.map((s, i) => (
            <Link key={s} to={`/admin/orders?status=${s}`} style={{ "--i": i } as React.CSSProperties}
              className="enter card card-link group block p-4 sm:p-6">
              <p className="eyebrow flex items-center justify-between gap-2">{statusLabel[s]}
                <ArrowUpRight className="size-4 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden /></p>
              <p className="num mt-2 text-[40px] font-bold leading-none tracking-[-0.03em]">{counts.data?.[s] ?? 0}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
        <BaseMap className="h-96 shadow-[var(--shadow-sm)]"
          fitTo={(restaurants.data ?? []).map((r) => ({ lat: r.lat, lng: r.lng }))}>
          {restaurants.data?.map((r) => (
            <Marker key={r.id} longitude={r.lng} latitude={r.lat} anchor="bottom">
              <div title={r.name} className="flex size-7 items-center justify-center rounded-full border-2 border-surface bg-ink text-on-dark shadow-[var(--shadow-hover)]">
                <Store className="size-3.5" />
              </div>
            </Marker>
          ))}
          {couriers.data?.filter((c) => c.location).map((c) => (
            <Marker key={c.id} longitude={c.location!.lng} latitude={c.location!.lat} anchor="center">
              <div title={`${c.name}${c.available ? " (online)" : " (offline)"}`}
                className={`flex size-8 items-center justify-center rounded-full border-2 border-surface shadow-[var(--shadow-hover)] ${c.available ? "bg-action text-on-dark" : "bg-surface-2 text-muted"}`}>
                <Bike className="size-4" />
              </div>
            </Marker>
          ))}
        </BaseMap>
        <Card className="card-pad">
          <h3 className="h3 mb-4">Couriers</h3>
          <ul className="divide-y divide-line-soft text-sm">
            {couriers.data?.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0 truncate">{c.name} <span className="text-muted">· {c.vehicle.toLowerCase()}</span></span>
                {!c.active ? <Pill tone="danger">Deactivated</Pill> : c.available ? <Pill tone="online">Online</Pill> : <Pill>Offline</Pill>}
              </li>
            ))}
          </ul>
          <Link to="/admin/couriers" className="link mt-2 inline-flex min-h-11 items-center text-sm">Manage couriers</Link>
        </Card>
      </section>

      <section>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h2 className="h2">Performance</h2>
          <RangePicker days={days} onChange={setDays} />
        </div>
        {stats.data ? <AnalyticsView data={stats.data} platform /> : <Spinner />}
      </section>
    </div>
  );
}

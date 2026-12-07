import { useState } from "react";
import { Link } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { Marker } from "react-map-gl/maplibre";
import { Bike, Store } from "lucide-react";
import { activeCounts, listCouriers, listRestaurants, platformAnalytics } from "../../api/endpoints";
import type { OrderStatus } from "../../api/types";
import { RangePicker, rangeFor } from "../../components/charts";
import { statusLabel } from "../../components/StatusBadge";
import { Card, PageHeader, Spinner } from "../../components/ui";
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
    <div className="space-y-6">
      <PageHeader title="Platform overview" subtitle="Live operations and performance" />

      <section>
        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">
          Live now · {openTotal} open order{openTotal === 1 ? "" : "s"} · {online.length} courier{online.length === 1 ? "" : "s"} online
        </h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {PIPELINE.map((s) => (
            <Link key={s} to={`/admin/orders?status=${s}`}>
              <Card className="p-4 transition hover:border-primary">
                <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{statusLabel[s]}</p>
                <p className="mt-1 text-3xl font-bold tabular-nums">{counts.data?.[s] ?? 0}</p>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <BaseMap className="h-96"
          fitTo={(restaurants.data ?? []).map((r) => ({ lat: r.lat, lng: r.lng }))}>
          {restaurants.data?.map((r) => (
            <Marker key={r.id} longitude={r.lng} latitude={r.lat} anchor="bottom">
              <div title={r.name} className="flex size-7 items-center justify-center rounded-full border-2 border-white bg-ink text-white shadow">
                <Store className="size-3.5" />
              </div>
            </Marker>
          ))}
          {couriers.data?.filter((c) => c.location).map((c) => (
            <Marker key={c.id} longitude={c.location!.lng} latitude={c.location!.lat} anchor="center">
              <div title={`${c.name}${c.available ? " (online)" : " (offline)"}`}
                className={`flex size-8 items-center justify-center rounded-full border-2 border-white shadow ${c.available ? "bg-primary text-ink" : "bg-line text-ink-muted"}`}>
                <Bike className="size-4" />
              </div>
            </Marker>
          ))}
        </BaseMap>
        <Card className="p-4">
          <h3 className="mb-3 font-bold">Couriers</h3>
          <ul className="space-y-2 text-sm">
            {couriers.data?.map((c) => (
              <li key={c.id} className="flex items-center justify-between">
                <span>{c.name} <span className="text-ink-muted">· {c.vehicle.toLowerCase()}</span></span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${c.available && c.active ? "bg-primary-soft" : "bg-bg text-ink-muted"}`}>
                  {!c.active ? "Deactivated" : c.available ? "Online" : "Offline"}
                </span>
              </li>
            ))}
          </ul>
          <Link to="/admin/couriers" className="mt-4 inline-block text-sm font-semibold text-primary-dark hover:underline">Manage couriers</Link>
        </Card>
      </section>

      <section>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold">Performance</h2>
          <RangePicker days={days} onChange={setDays} />
        </div>
        {stats.data ? <AnalyticsView data={stats.data} platform /> : <Spinner />}
      </section>
    </div>
  );
}

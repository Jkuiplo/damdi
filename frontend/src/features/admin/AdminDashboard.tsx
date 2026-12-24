import { tr } from "../../i18n";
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
    <div className="space-y-10">
      <PageHeader title={tr("Platform overview")} />

      <section>
        <h2 className="num -mt-1 mb-5 flex items-center gap-2 text-[15px] text-muted">
          <span className="online-dot" aria-hidden />
          {tr("Live now ·")} {openTotal === 1 ? tr("1 open order") : tr("{{v0}} open orders", { v0: openTotal })} · {" "}
          {online.length === 1 ? tr("1 courier online") : tr("{{v0}} couriers online", { v0: online.length })}
        </h2>
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-5">
          {PIPELINE.map((s, i) => (
            <Link key={s} to={`/admin/orders?status=${s}`} style={{ "--i": i } as React.CSSProperties}
              className="enter card group block pt-3">
              <p className="eyebrow flex items-center justify-between gap-2">{statusLabel[s]}
                <ArrowUpRight className="size-4 opacity-0 transition-opacity group-hover:opacity-100" aria-hidden /></p>
              <p className="num mt-1 text-[28px] font-semibold leading-tight tracking-[-0.02em] group-hover:text-link">{counts.data?.[s] ?? 0}</p>
            </Link>
          ))}
        </div>
      </section>

      <section className="grid items-start gap-6 lg:grid-cols-[2fr_1fr]">
        <BaseMap className="h-80"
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
                className={`flex size-8 items-center justify-center rounded-full border-2 border-surface shadow-[var(--shadow-hover)] ${c.available ? "bg-action text-on-action" : "bg-surface-2 text-muted"}`}>
                <Bike className="size-4" />
              </div>
            </Marker>
          ))}
        </BaseMap>
        <Card className="card-pad">
          <h3 className="h3 mb-4">{tr("Couriers")}</h3>
          <ul className="divide-y divide-line-soft text-[15px]">
            {couriers.data?.map((c) => (
              <li key={c.id} className="flex items-center justify-between gap-2 py-2">
                <span className="min-w-0 truncate">{c.name} <span className="text-muted">· {tr(c.vehicle.toLowerCase())}</span></span>
                {!c.active ? <Pill tone="danger">{tr("Deactivated")}</Pill> : c.available ? <Pill tone="online">{tr("Online")}</Pill> : <Pill>{tr("Offline")}</Pill>}
              </li>
            ))}
          </ul>
          <Link to="/admin/couriers" className="link mt-2 inline-flex min-h-11 items-center text-sm">{tr("Manage couriers")}</Link>
        </Card>
      </section>

      <section>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <h2 className="h2">{tr("Performance")}</h2>
          <RangePicker days={days} onChange={setDays} />
        </div>
        {stats.data ? <AnalyticsView data={stats.data} platform /> : <Spinner />}
      </section>
    </div>
  );
}

import { tr } from "../../i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { CourierStats } from "./CourierStats";
import { BarChart3, Banknote, Bike, ChefHat, CreditCard, MapPin, Navigation, PackageCheck, Phone, Power, Store } from "lucide-react";
import { availableOrders, claimOrder, courierMe, courierOrders, setAvailability, transition } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Order } from "../../api/types";
import { StatusBadge } from "../../components/StatusBadge";
import { Button, Card, EmptyState, ErrorBox, Notice, PageHeader, Spinner } from "../../components/ui";
import { POLL } from "../../config";
import { km, minutes, money, shortId } from "../../lib/format";
import { addressDetails } from "../../lib/address";
import { DeliveryMap } from "../../map/DeliveryMap";
import { useLiveDelivery } from "../../map/useLiveDelivery";
import { GiveBack } from "./GiveBack";
import { OfferCards } from "./OfferCard";
import { PhotoUpload } from "./PhotoUpload";
import { useLocationReporter, type ReporterState } from "./useLocationReporter";

export function CourierPage() {
  const [showStats, setShowStats] = useState(false);
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ["courier-me"], queryFn: courierMe, refetchInterval: 15_000 });
  const online = !!me.data?.available;
  const gps = useLocationReporter(online);
  const mine = useQuery({ queryKey: ["courier-orders"], queryFn: () => courierOrders(true), refetchInterval: POLL.orders });
  const open = useQuery({ queryKey: ["available-orders"], queryFn: availableOrders, refetchInterval: POLL.orders, enabled: online });

  const toggle = useMutation({
    mutationFn: () => setAvailability(!online),
    onSuccess: (c) => queryClient.setQueryData(["courier-me"], c),
  });
  const claim = useMutation({
    mutationFn: claimOrder,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["courier-orders"] });
      queryClient.invalidateQueries({ queryKey: ["available-orders"] });
    },
  });

  if (me.isLoading) return <Spinner />;
  if (me.error) return <ErrorBox>{errorMessage(me.error)}</ErrorBox>;

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={tr("Hi, {{v0}}", { v0: me.data!.name.split(" ")[0] })} subtitle={<LocationStatus state={gps.state} problem={gps.problem} />}
        actions={<>
          <Button variant={showStats ? "ink" : "secondary"} aria-expanded={showStats} onClick={() => setShowStats(v => !v)}>
            <BarChart3 className="size-4" aria-hidden /> {tr("My statistics")}
          </Button>
          <Button variant={online ? "secondary" : "primary"} loading={toggle.isPending} onClick={() => toggle.mutate()}>
            <Power className="size-4" aria-hidden /> {online ? tr("Go offline") : tr("Go online")}
          </Button>
        </>} />
      {toggle.error && <div className="mb-6"><ErrorBox>{errorMessage(toggle.error)}</ErrorBox></div>}

      <OfferCards online={online} />
      {showStats && <CourierStats courierId={me.data!.id} />}

      <h2 className="eyebrow mb-4">{tr("My deliveries")}</h2>
      <div className="mb-12 space-y-6">
        {mine.data?.length === 0 && <EmptyState icon={<Bike />} title={tr("No active deliveries")}>{tr("Take an order below.")}</EmptyState>}
        {mine.data?.map((o) => <ActiveDelivery key={o.id} order={o} />)}
      </div>

      <h2 className="eyebrow mb-4">{tr("Available orders")}</h2>
      {!online ? (
        <EmptyState icon={<Power />} title={tr("You are offline")}>{tr("Go online to see and take orders.")}</EmptyState>
      ) : (
        <div className="space-y-3">
          {claim.error && <ErrorBox>{errorMessage(claim.error)}</ErrorBox>}
          {open.data?.length === 0 && <EmptyState icon={<Store />} title={tr("No orders waiting")}>{tr("New orders appear here automatically.")}</EmptyState>}
          {open.data?.map((o) => (
            <Card key={o.id} label={tr("Order #{{v0}}", { v0: shortId(o.id) })} className="enter flex flex-wrap items-center gap-4 p-4 sm:px-6">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2"><p className="h3">{o.restaurantName}</p><StatusBadge status={o.status} /></div>
                <p className="flex items-start gap-2 text-sm text-muted"><Store className="mt-0.5 size-4 shrink-0" aria-hidden /> {o.restaurantAddress}</p>
                <p className="flex items-start gap-2 text-sm text-muted"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden /> {o.dropoffAddress}</p>
                <p className="num text-sm text-muted">{o.paymentStatus === "PAY_ON_DELIVERY" ? tr("Cash: collect {{v0}}", { v0: money(o.totalMinor) }) : tr("Paid by card")}</p>
              </div>
              <Button className="max-sm:w-full" loading={claim.isPending && claim.variables === o.id} onClick={() => claim.mutate(o.id)}>
                {tr("Take order")}
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

function LocationStatus({ state, problem }: { state: ReporterState; problem: string | null }) {
  const text: Record<ReporterState, string> = {
    off: tr("Offline: your location is not shared"),
    waiting: tr("Waiting for GPS…"),
    sharing: tr("Online: sharing your location every few seconds"),
    unavailable: `Online, but no location: ${problem ?? tr("not available")} (demo: scripts/courier-sim)`,
  };
  return (
    <span className="flex items-center gap-2">
      {state === "sharing" ? <span className="online-dot shrink-0" aria-hidden /> : <Navigation className="size-4 shrink-0" aria-hidden />}
      {text[state]}
    </span>
  );
}

function ActiveDelivery({ order }: { order: Order }) {
  const queryClient = useQueryClient();
  const live = useLiveDelivery(order);
  const pickUp = useMutation({
    mutationFn: () => transition(order.id, "PICKED_UP"),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["courier-orders"] }),
  });
  const leg = live.routes[0];

  return (
    <Card label={tr("Order #{{v0}}", { v0: shortId(order.id) })} className="p-2">
      <div className="flex flex-wrap items-start justify-between gap-2 px-2 pb-4 pt-2 sm:px-4 sm:pt-4">
        <div className="min-w-0 space-y-1">
          <p className="eyebrow num">#{shortId(order.id)}</p>
          <p className="h3">{order.restaurantName} → {order.dropoffAddress}</p>
          {addressDetails(order.address) && <p className="text-sm">{addressDetails(order.address)}</p>}
          {order.contactPhone && (
            <a href={`tel:${order.contactPhone.replace(/[^+\d]/g, "")}`}
              className="btn btn-secondary btn-sm mt-2 num">
              <Phone className="size-4" aria-hidden /> {order.contactPhone}
            </a>
          )}
          {order.comment && <p className="text-sm text-muted">{tr("Note:")} {order.comment}</p>}
        </div>
        <StatusBadge status={order.status} />
      </div>
      <DeliveryMap live={live} order={order} className="h-72 sm:h-80" />
      <div className="space-y-4 px-2 pb-2 pt-4 sm:px-4 sm:pb-4">
        {leg && (
          <p className="num text-sm text-muted">
            {live.phase === "to-customer" ? tr("To customer") : tr("To restaurant")}: <b className="text-ink">{km(leg.distanceMeters)}</b>{tr(", about")} <b className="text-ink">{minutes(leg.durationSeconds)}</b>
            {leg.approximate && tr(" · approximate, retrying route")}
          </p>
        )}
        <ul className="space-y-1 text-[15px]">{order.items.map((i) => <li key={i.menuItemId}><b className="num">{i.quantity}×</b> {i.name}</li>)}</ul>
        <CashNote order={order} />
        {pickUp.error && <ErrorBox>{errorMessage(pickUp.error)}</ErrorBox>}
        {(order.status === "ACCEPTED" || order.status === "PREPARING") && (
          <Notice icon={<ChefHat />}>{tr("The kitchen is still preparing this order.")}</Notice>
        )}
        {order.status === "READY" && (
          <Button size="lg" className="w-full" loading={pickUp.isPending} onClick={() => pickUp.mutate()}>
            <PackageCheck className="size-5" aria-hidden /> {tr("I picked up the order")}
          </Button>
        )}
        {order.status === "PICKED_UP" && <PhotoUpload orderId={order.id} />}
        {["ACCEPTED", "PREPARING", "READY"].includes(order.status) && <GiveBack orderId={order.id} />}
      </div>
    </Card>
  );
}

/** What the courier does about money at the door: collect cash, or nothing (paid by card). */
function CashNote({ order }: { order: Order }) {
  if (order.paymentStatus === "PAY_ON_DELIVERY") {
    return (
      <Notice tone="ink" icon={<Banknote />} className="num font-semibold">{tr("Collect")} {money(order.totalMinor)} {tr("cash")}</Notice>
    );
  }
  return (
    <Notice icon={<CreditCard />} className="font-semibold">{tr("Paid by card: nothing to collect")}</Notice>
  );
}

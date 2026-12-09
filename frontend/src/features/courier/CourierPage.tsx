import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Bike, CreditCard, MapPin, Navigation, PackageCheck, Phone, Power, Store } from "lucide-react";
import { availableOrders, claimOrder, courierMe, courierOrders, setAvailability, transition } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Order } from "../../api/types";
import { StatusBadge } from "../../components/StatusBadge";
import { Button, Card, EmptyState, ErrorBox, PageHeader, Spinner } from "../../components/ui";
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
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ["courier-me"], queryFn: courierMe });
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
      <PageHeader title={`Hi, ${me.data!.name.split(" ")[0]}`} subtitle={<LocationStatus state={gps.state} problem={gps.problem} />}
        actions={
          <Button variant={online ? "secondary" : "primary"} loading={toggle.isPending} onClick={() => toggle.mutate()}>
            <Power className="size-4" /> {online ? "Go offline" : "Go online"}
          </Button>
        } />
      {toggle.error && <ErrorBox>{errorMessage(toggle.error)}</ErrorBox>}

      <OfferCards online={online} />

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">My deliveries</h2>
      <div className="mb-8 space-y-4">
        {mine.data?.length === 0 && <EmptyState icon={<Bike />} title="No active deliveries">Take an order below.</EmptyState>}
        {mine.data?.map((o) => <ActiveDelivery key={o.id} order={o} />)}
      </div>

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-ink-muted">Available orders</h2>
      {!online ? (
        <EmptyState icon={<Power />} title="You are offline">Go online to see and take orders.</EmptyState>
      ) : (
        <div className="space-y-3">
          {claim.error && <ErrorBox>{errorMessage(claim.error)}</ErrorBox>}
          {open.data?.length === 0 && <EmptyState title="No orders waiting">New orders appear here automatically.</EmptyState>}
          {open.data?.map((o) => (
            <Card key={o.id} label={`Order #${shortId(o.id)}`} className="flex flex-wrap items-center gap-3 p-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2"><p className="font-semibold">{o.restaurantName}</p><StatusBadge status={o.status} /></div>
                <p className="mt-1 flex items-center gap-1 text-sm text-ink-muted"><Store className="size-3.5" /> {o.restaurantAddress}</p>
                <p className="flex items-center gap-1 text-sm text-ink-muted"><MapPin className="size-3.5" /> {o.dropoffAddress}</p>
                <p className="text-sm text-ink-muted">{o.paymentStatus === "PAY_ON_DELIVERY" ? `Cash: collect ${money(o.totalMinor)}` : "Paid by card"}</p>
              </div>
              <Button loading={claim.isPending && claim.variables === o.id} onClick={() => claim.mutate(o.id)}>
                Take order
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
    off: "Offline: your location is not shared",
    waiting: "Waiting for GPS…",
    sharing: "Online: sharing your location every few seconds",
    unavailable: `Online, but no location: ${problem ?? "not available"} (demo: scripts/courier-sim)`,
  };
  return <span className="flex items-center gap-1.5"><Navigation className="size-3.5" /> {text[state]}</span>;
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
    <Card label={`Order #${shortId(order.id)}`} className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-2 p-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">#{shortId(order.id)}</p>
          <p className="font-semibold">{order.restaurantName} → {order.dropoffAddress}</p>
          {addressDetails(order.address) && <p className="text-sm">{addressDetails(order.address)}</p>}
          {order.contactPhone && (
            <a href={`tel:${order.contactPhone.replace(/[^+\d]/g, "")}`}
              className="inline-flex items-center gap-1 text-sm font-semibold text-primary-dark hover:underline">
              <Phone className="size-3.5" /> {order.contactPhone}
            </a>
          )}
          {order.comment && <p className="text-sm text-ink-muted">Note: {order.comment}</p>}
        </div>
        <StatusBadge status={order.status} />
      </div>
      <DeliveryMap live={live} order={order} className="mx-4 h-72 sm:h-80" />
      <div className="space-y-3 p-4">
        {leg && (
          <p className="text-sm text-ink-muted">
            {live.phase === "to-customer" ? "To customer" : "To restaurant"}: <b className="text-ink">{km(leg.distanceMeters)}</b>,
            about <b className="text-ink">{minutes(leg.durationSeconds)}</b>
          </p>
        )}
        <ul className="text-sm">{order.items.map((i) => <li key={i.menuItemId}>{i.quantity}× {i.name}</li>)}</ul>
        <CashNote order={order} />
        {pickUp.error && <ErrorBox>{errorMessage(pickUp.error)}</ErrorBox>}
        {(order.status === "ACCEPTED" || order.status === "PREPARING") && (
          <p className="rounded-xl bg-primary-soft px-3 py-2 text-sm">The kitchen is still preparing this order.</p>
        )}
        {order.status === "READY" && (
          <Button className="w-full py-3" loading={pickUp.isPending} onClick={() => pickUp.mutate()}>
            <PackageCheck className="size-4" /> I picked up the order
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
      <p className="flex items-center gap-2 rounded-xl bg-accent-soft px-3 py-2 text-sm font-semibold">
        <Banknote className="size-4" /> Collect {money(order.totalMinor)} cash
      </p>
    );
  }
  return (
    <p className="flex items-center gap-2 rounded-xl bg-primary-soft px-3 py-2 text-sm font-semibold">
      <CreditCard className="size-4" /> Paid by card: nothing to collect
    </p>
  );
}

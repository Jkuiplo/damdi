import { tr } from "../../i18n";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Bike, ChefHat, CreditCard, Navigation, PackageCheck, Phone, Power, Store } from "lucide-react";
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
      <PageHeader title={tr("Hi, {{v0}}", { v0: me.data!.name.split(" ")[0] })} subtitle={<LocationStatus state={gps.state} problem={gps.problem} />} />
      <Button variant={online ? "secondary" : "primary"} size="lg" className="mb-8 w-full sm:w-auto" loading={toggle.isPending} onClick={() => toggle.mutate()}>
        <Power className="size-5" aria-hidden /> {online ? tr("Go offline") : tr("Go online")}
      </Button>
      {toggle.error && <div className="mb-6"><ErrorBox>{errorMessage(toggle.error)}</ErrorBox></div>}

      <OfferCards online={online} />

      <h2 className="h3 mb-3">{tr("My deliveries")}</h2>
      <div className="mb-8 space-y-6">
        {mine.data?.length === 0 && <EmptyState icon={<Bike />} title={tr("No active deliveries")}>{tr("Take an order below.")}</EmptyState>}
        {mine.data?.map((o) => <ActiveDelivery key={o.id} order={o} />)}
      </div>

      <h2 className="h3 mb-1">{tr("Available orders")}</h2>
      {!online ? (
        <EmptyState icon={<Power />} title={tr("You are offline")}>{tr("Go online to see and take orders.")}</EmptyState>
      ) : (
        <div>
          {claim.error && <ErrorBox>{errorMessage(claim.error)}</ErrorBox>}
          {open.data?.length === 0 && <EmptyState icon={<Store />} title={tr("No orders waiting")}>{tr("New orders appear here automatically.")}</EmptyState>}
          {open.data?.map((o) => (
            <Card key={o.id} label={tr("Order #{{v0}}", { v0: shortId(o.id) })} className="enter py-4">
              <div className="flex items-baseline justify-between gap-3"><p className="h2 min-w-0">{o.restaurantName}</p><StatusBadge status={o.status} /></div>
              <Trip from={o.restaurantAddress} to={o.dropoffAddress} />
              <p className="num mb-4 mt-2 text-[15px]">{o.paymentStatus === "PAY_ON_DELIVERY" ? tr("Cash: collect {{v0}}", { v0: money(o.totalMinor) }) : tr("Paid by card")}</p>
              <Button size="lg" className="w-full" loading={claim.isPending && claim.variables === o.id} onClick={() => claim.mutate(o.id)}>
                {tr("Take order")}
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}

/** Where from and where to, one under the other. */
export function Trip({ from, to }: { from: React.ReactNode; to: React.ReactNode }) {
  return (
    <dl className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[15px]">
      <dt className="text-muted">{tr("From:")}</dt><dd>{from}</dd>
      <dt className="text-muted">{tr("To:")}</dt><dd>{to}</dd>
    </dl>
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

  const pickedUp = order.status === "PICKED_UP";

  return (
    <Card label={tr("Order #{{v0}}", { v0: shortId(order.id) })} className="pt-4">
      <DeliveryMap live={live} order={order} className="h-60 sm:h-80" />
      <div className="mt-4 flex items-baseline justify-between gap-3 text-[15px]">
        <span className="text-muted">{pickedUp ? tr("To customer") : tr("To restaurant")} <span className="num">· #{shortId(order.id)}</span></span>
        <StatusBadge status={order.status} />
      </div>
      {/* the address to go to now, large */}
      <p className="h1 mt-1">{pickedUp ? order.dropoffAddress : order.restaurantName}</p>
      {leg && (
        <p className="num mt-1 text-[15px]">
          {km(leg.distanceMeters)}{tr(", about")} {minutes(leg.durationSeconds)}
          {leg.approximate && <span className="text-muted">{tr(" · approximate, retrying route")}</span>}
        </p>
      )}
      <Trip from={pickedUp ? order.restaurantName : order.restaurantAddress}
        to={<>{order.dropoffAddress}{addressDetails(order.address) && <span className="block">{addressDetails(order.address)}</span>}</>} />
      {order.comment && <p className="mt-2 text-[15px]"><span className="text-muted">{tr("Note:")}</span> {order.comment}</p>}
      {order.contactPhone && (
        <a href={`tel:${order.contactPhone.replace(/[^+\d]/g, "")}`} className="btn btn-secondary num mt-4 w-full">
          <Phone className="size-4" aria-hidden /> {order.contactPhone}
        </a>
      )}
      <div className="mt-4 space-y-4 border-t border-line-soft pt-4">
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
      <Notice tone="action" icon={<Banknote />} className="num text-base! font-semibold">{tr("Collect")} {money(order.totalMinor)} {tr("cash")}</Notice>
    );
  }
  return (
    <Notice icon={<CreditCard />} className="font-semibold">{tr("Paid by card: nothing to collect")}</Notice>
  );
}

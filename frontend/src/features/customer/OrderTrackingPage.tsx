import { tr } from "../../i18n";
import { useCart } from "../../cart/CartContext";
import { Link, useNavigate, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bike, CircleCheck, Clock, MapPin } from "lucide-react";
import { getMenu, getOrder, orderRatings, photos, transition } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Order } from "../../api/types";
import { StatusBadge } from "../../components/StatusBadge";
import { StatusProgress, StatusTimeline } from "../../components/StatusTimeline";
import { RateFood } from "./RateFood";
import { Button, Card, ErrorBox, Spinner } from "../../components/ui";
import { POLL } from "../../config";
import { km, minutes, money, shortId, shortTime } from "../../lib/format";
import { DeliveryMap } from "../../map/DeliveryMap";
import { useLiveDelivery } from "../../map/useLiveDelivery";
import { addressDetails, paymentText } from "../../lib/address";

export function OrderTrackingPage() {
  const { id = "" } = useParams();
  const { data: order, isLoading, error } = useQuery({
    queryKey: ["order", id],
    queryFn: () => getOrder(id),
    // poll until the order is finished
    refetchInterval: (q) => (q.state.data && ["DELIVERED", "CANCELLED"].includes(q.state.data.status) ? false : POLL.orders),
  });
  if (isLoading) return <Spinner />;
  if (error || !order) return <ErrorBox>{tr("Order not found.")}</ErrorBox>;
  return <Tracking order={order} />;
}

function Tracking({ order }: { order: Order }) {
  const live = useLiveDelivery(order);
  const queryClient = useQueryClient();
  const cart = useCart();
  const navigate = useNavigate();
  const repeat = useMutation({
    mutationFn: async () => {
      const menu = await getMenu(order.restaurantId);
      const items = menu.categories.flatMap(category => category.items);
      const lines = order.items.flatMap(line => {
        const item = items.find(item => item.id === line.menuItemId && item.available);
        return item ? [{ item, quantity: line.quantity }] : [];
      });
      if (!lines.length) throw new Error(tr("These dishes are no longer available."));
      const changes = [
        lines.length !== order.items.length && tr("Unavailable items will be skipped."),
        cart.count > 0 && tr("This will replace your current cart."),
      ].filter(Boolean);
      if (changes.length && !window.confirm(changes.join(" ") + tr(" Continue?"))) return;
      cart.replace(menu.restaurant, lines);
      navigate("/cart");
    },
  });
  const cancel = useMutation({
    mutationFn: () => transition(order.id, "CANCELLED", tr("Cancelled by customer")),
    onSuccess: (o) => queryClient.setQueryData(["order", o.id], o),
  });
  const ratings = useQuery({
    queryKey: ["ratings", order.id],
    queryFn: () => orderRatings(order.id),
    enabled: order.status === "DELIVERED",
  });
  const proof = useQuery({
    queryKey: ["photos", order.id],
    queryFn: () => photos(order.id),
    enabled: order.status === "DELIVERED" && !!order.courierId,
  });
  const verified = proof.data?.find((p) => p.status === "VERIFIED");

  const headline = {
    preparing: order.status === "CREATED" ? tr("Waiting for the restaurant to accept") : tr("The kitchen is preparing your food"),
    "to-restaurant": tr("{{v0}} is heading to the restaurant", { v0: live.courierName ?? tr("Your courier") }),
    "to-customer": tr("{{v0}} is on the way", { v0: live.courierName ?? tr("Your courier") }),
    done: order.status === "DELIVERED" ? tr("Delivered. Enjoy your meal!") : tr("This order was cancelled"),
  }[live.phase];

  return (
    <div>
      <Link to="/orders" className="link-quiet -mt-4 mb-4">
        <ArrowLeft className="size-4" aria-hidden /> {tr("My orders")}
      </Link>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
        <div className="space-y-6">
          <div>
            <div className="flex flex-wrap items-center gap-x-3">
              <p className="eyebrow num">{tr("Order #")}{shortId(order.id)}</p>
              <StatusBadge status={order.status} />
            </div>
            <h1 className="h1 mt-1">{headline}</h1>
            {live.etaSeconds != null && live.phase !== "done" && (
              <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-[15px]">
                <span className="num flex items-center gap-2 font-semibold">
                  <Clock className="size-4 text-action" aria-hidden />
                  {tr("Arrives in ~")}{minutes(live.etaSeconds)}
                  <span className="font-normal text-muted">
                    {tr("(around")} {shortTime(new Date(Date.now() + live.etaSeconds * 1000).toISOString())})
                  </span>
                </span>
                {live.distanceMeters != null && (
                  <span className="num flex items-center gap-2 text-muted"><MapPin className="size-4" aria-hidden /> {km(live.distanceMeters)}</span>
                )}
                {live.routes.some((r) => r.approximate) && (
                  <span className="text-xs text-muted">{tr("ETA approximate (routing unavailable)")}</span>
                )}
              </div>
            )}
            <div className="mt-5"><StatusProgress order={order} /></div>
          </div>
          {ratings.data && ratings.data.deliveredAt && (ratings.data.canRate || ratings.data.dishes.some((d) => d.stars != null)) && (
            <RateFood ratings={ratings.data} />
          )}
          <DeliveryMap live={live} order={order} className={live.phase === "done" ? "h-56" : "h-[45vh] min-h-72"} />
          {order.courierId && live.phase !== "done" && (
            <Card className="flex items-center gap-3 pt-4">
              <div className="relative flex size-11 shrink-0 items-center justify-center rounded-xl bg-surface-2">
                <Bike className="size-5" aria-hidden />
                {live.courier && <span className="online-dot absolute -right-0.5 -top-0.5 ring-2 ring-surface" aria-hidden />}
              </div>
              <div className="min-w-0">
                <p className="font-semibold">{live.courierName ?? tr("Courier assigned")}</p>
                <p className="text-sm text-muted">{live.courier ? tr("Live location, updated every few seconds") : tr("Waiting for the courier's location")}</p>
              </div>
            </Card>
          )}
          {verified?.downloadUrl && (
            <Card className="pt-4">
              <p className="mb-3 flex items-center gap-2 text-[15px] font-semibold">
                <CircleCheck className="size-4 text-action" aria-hidden /> {tr("Delivery photo (verified)")}
              </p>
              <img src={verified.downloadUrl} alt={tr("Delivery proof")} className="max-h-80 w-full rounded-[var(--radius-media)] object-cover" />
            </Card>
          )}
        </div>
        <div className="space-y-6 lg:sticky lg:top-[calc(var(--header-h,64px)+24px)]">
          <Card className="card-pad">
            <h2 className="h3 mb-3">{tr("Status")}</h2>
            <StatusTimeline order={order} />
          </Card>
          <Card className="card-pad">
            <h2 className="h3 mb-1">{order.restaurantName}</h2>
            <p className="text-sm text-muted">{tr("To:")} {order.dropoffAddress}</p>
            {addressDetails(order.address) && <p className="text-sm text-muted">{addressDetails(order.address)}</p>}
            <p className="mb-4 text-sm text-muted">{paymentText(order.paymentMethod, order.paymentStatus)}</p>
            <ul className="num space-y-2 text-[15px]">
              {order.items.map((i) => (
                <li key={i.menuItemId} className="flex justify-between gap-4">
                  <span>{i.quantity}× {i.name}</span>
                  <span>{money(i.unitPriceMinor != null ? i.unitPriceMinor * i.quantity : null)}</span>
                </li>
              ))}
            </ul>
            <div className="num mt-4 space-y-2 text-[15px]">
              <div className="flex justify-between text-muted"><span>{tr("Delivery")}</span><span>{money(order.deliveryFeeMinor)}</span></div>
              <div className="flex justify-between text-lg font-bold"><span>{tr("Total")}</span><span>{money(order.totalMinor)}</span></div>
            </div>
            {live.phase === "done" && <Button className="mt-4 w-full" loading={repeat.isPending} onClick={() => repeat.mutate()}>{tr("Order again")}</Button>}
            {repeat.error && <ErrorBox>{repeat.error.message}</ErrorBox>}
            {order.status === "CREATED" && (
              <>
                {cancel.error && <div className="mt-4"><ErrorBox>{errorMessage(cancel.error)}</ErrorBox></div>}
                <Button variant="danger" className="mt-4 w-full" loading={cancel.isPending} onClick={() => cancel.mutate()}>
                  {tr("Cancel order")}
                </Button>
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

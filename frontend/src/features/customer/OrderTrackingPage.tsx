import { Link, useParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Bike, CircleCheck, Clock, MapPin } from "lucide-react";
import { getOrder, orderRatings, photos, transition } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Order } from "../../api/types";
import { StatusBadge } from "../../components/StatusBadge";
import { StatusTimeline } from "../../components/StatusTimeline";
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
  if (error || !order) return <ErrorBox>Order not found.</ErrorBox>;
  return <Tracking order={order} />;
}

function Tracking({ order }: { order: Order }) {
  const live = useLiveDelivery(order);
  const queryClient = useQueryClient();
  const cancel = useMutation({
    mutationFn: () => transition(order.id, "CANCELLED", "Cancelled by customer"),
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
    preparing: order.status === "CREATED" ? "Waiting for the restaurant to accept" : "The kitchen is preparing your food",
    "to-restaurant": `${live.courierName ?? "Your courier"} is heading to the restaurant`,
    "to-customer": `${live.courierName ?? "Your courier"} is on the way`,
    done: order.status === "DELIVERED" ? "Delivered. Enjoy your meal!" : "This order was cancelled",
  }[live.phase];

  return (
    <div>
      <Link to="/orders" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" /> My orders
      </Link>
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="space-y-4">
          {ratings.data && ratings.data.deliveredAt && (ratings.data.canRate || ratings.data.dishes.some((d) => d.stars != null)) && (
            <RateFood ratings={ratings.data} />
          )}
          <Card className="p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Order #{shortId(order.id)}</p>
              <StatusBadge status={order.status} />
            </div>
            <h1 className="mt-2 text-xl font-bold">{headline}</h1>
            {live.etaSeconds != null && live.phase !== "done" && (
              <div className="mt-3 flex flex-wrap gap-4 text-sm">
                <span className="flex items-center gap-1.5 font-semibold">
                  <Clock className="size-4 text-primary-dark" />
                  Arrives in ~{minutes(live.etaSeconds)}
                  <span className="font-normal text-ink-muted">
                    (around {shortTime(new Date(Date.now() + live.etaSeconds * 1000).toISOString())})
                  </span>
                </span>
                {live.distanceMeters != null && (
                  <span className="flex items-center gap-1.5 text-ink-muted"><MapPin className="size-4" /> {km(live.distanceMeters)}</span>
                )}
                {live.routes.some((r) => r.approximate) && (
                  <span className="text-xs text-ink-muted">ETA approximate (routing unavailable)</span>
                )}
              </div>
            )}
          </Card>
          <DeliveryMap live={live} order={order} className="h-[55vh] min-h-80" />
          {order.courierId && live.phase !== "done" && (
            <Card className="flex items-center gap-3 p-4">
              <div className="flex size-10 items-center justify-center rounded-full bg-primary-soft"><Bike className="size-5" /></div>
              <div>
                <p className="font-semibold">{live.courierName ?? "Courier assigned"}</p>
                <p className="text-sm text-ink-muted">{live.courier ? "Live location, updated every few seconds" : "Waiting for the courier's location"}</p>
              </div>
            </Card>
          )}
          {verified?.downloadUrl && (
            <Card className="p-4">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
                <CircleCheck className="size-4 text-primary-dark" /> Delivery photo (verified)
              </p>
              <img src={verified.downloadUrl} alt="Delivery proof" className="max-h-72 rounded-xl border border-line object-cover" />
            </Card>
          )}
        </div>
        <div className="space-y-4">
          <Card className="p-5">
            <h2 className="mb-4 font-bold">Status</h2>
            <StatusTimeline order={order} />
          </Card>
          <Card className="p-5">
            <h2 className="mb-1 font-bold">{order.restaurantName}</h2>
            <p className="text-sm text-ink-muted">To: {order.dropoffAddress}</p>
            {addressDetails(order.address) && <p className="text-sm text-ink-muted">{addressDetails(order.address)}</p>}
            <p className="mb-3 text-sm text-ink-muted">{paymentText(order.paymentMethod, order.paymentStatus)}</p>
            <ul className="space-y-1 text-sm">
              {order.items.map((i) => (
                <li key={i.menuItemId} className="flex justify-between">
                  <span>{i.quantity}× {i.name}</span>
                  <span>{money(i.unitPriceMinor != null ? i.unitPriceMinor * i.quantity : null)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
              <div className="flex justify-between text-ink-muted"><span>Delivery</span><span>{money(order.deliveryFeeMinor)}</span></div>
              <div className="flex justify-between font-bold"><span>Total</span><span>{money(order.totalMinor)}</span></div>
            </div>
            {order.status === "CREATED" && (
              <>
                {cancel.error && <div className="mt-3"><ErrorBox>{errorMessage(cancel.error)}</ErrorBox></div>}
                <Button variant="danger" className="mt-4 w-full" loading={cancel.isPending} onClick={() => cancel.mutate()}>
                  Cancel order
                </Button>
              </>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}

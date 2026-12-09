import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Banknote, Check, CreditCard, MapPin, Store, X } from "lucide-react";
import { useEffect, useState } from "react";
import { acceptOffer, declineOffer, myOffers } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Offer } from "../../api/types";
import { Button, Card, ErrorBox } from "../../components/ui";
import { money } from "../../lib/format";

/** Offers are short-lived (45 s by default), so poll faster than the order lists. */
const OFFER_POLL = 2_000;

/**
 * The order offered to this courier, with a countdown. When it runs out the server passes the
 * order on; the card disappears on the next poll.
 */
export function OfferCards({ online }: { online: boolean }) {
  const offers = useQuery({ queryKey: ["offers"], queryFn: myOffers, refetchInterval: OFFER_POLL, enabled: online });
  if (!online || !offers.data?.length) return null;
  return (
    <div className="mb-8 space-y-3">
      {offers.data.map((o) => <OfferCard key={o.offerId} offer={o} receivedAt={offers.dataUpdatedAt} />)}
    </div>
  );
}

function OfferCard({ offer, receivedAt }: { offer: Offer; receivedAt: number }) {
  const queryClient = useQueryClient();
  const left = useSecondsLeft(offer.secondsLeft, receivedAt);
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["offers"] });
    queryClient.invalidateQueries({ queryKey: ["courier-orders"] });
    queryClient.invalidateQueries({ queryKey: ["available-orders"] });
  };
  const accept = useMutation({ mutationFn: () => acceptOffer(offer.offerId), onSettled: refresh });
  const decline = useMutation({ mutationFn: () => declineOffer(offer.offerId), onSettled: refresh });
  const busy = accept.isPending || decline.isPending;

  return (
    <Card label="New order offer" className="border-2 border-primary p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-primary-dark">New order for you</p>
          <p className="font-semibold">{offer.restaurantName}</p>
          <p className="mt-1 flex items-center gap-1 text-sm text-ink-muted">
            <Store className="size-3.5" /> {offer.restaurantAddress} · {offer.distanceKm.toFixed(1)} km from you
          </p>
          <p className="flex items-center gap-1 text-sm text-ink-muted"><MapPin className="size-3.5" /> {offer.dropoffAddress}</p>
          <p className="mt-1 flex items-center gap-1 text-sm">
            {offer.cashToCollectMinor > 0
              ? <><Banknote className="size-3.5" /> Cash: collect {money(offer.cashToCollectMinor)}</>
              : <><CreditCard className="size-3.5" /> Paid by card</>}
          </p>
        </div>
        <p className="shrink-0 text-center" aria-live="polite">
          <span className="block text-3xl font-bold tabular-nums">{left}</span>
          <span className="text-xs text-ink-muted">seconds</span>
        </p>
      </div>
      {(accept.error || decline.error) && <div className="mt-3"><ErrorBox>{errorMessage(accept.error ?? decline.error)}</ErrorBox></div>}
      <div className="mt-3 flex gap-2">
        <Button className="flex-1 py-3" loading={accept.isPending} disabled={busy || left === 0} onClick={() => accept.mutate()}>
          <Check className="size-4" /> Accept
        </Button>
        <Button variant="secondary" className="flex-1 py-3" loading={decline.isPending} disabled={busy || left === 0}
          onClick={() => decline.mutate()}>
          <X className="size-4" /> Decline
        </Button>
      </div>
    </Card>
  );
}

/** Counts down locally from the server's secondsLeft (no trust in the phone's clock). */
function useSecondsLeft(secondsLeft: number, receivedAt: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  return Math.max(0, secondsLeft - Math.floor((now - receivedAt) / 1000));
}

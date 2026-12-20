import { decimal, tr } from "../../i18n";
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
    <div className="mb-12 space-y-4">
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
    <Card label={tr("New order offer")} className="enter card-pad border-ink shadow-[var(--shadow-hover)] ring-1 ring-ink">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <p className="eyebrow text-ink!">{tr("New order for you")}</p>
          <p className="h3">{offer.restaurantName}</p>
          <p className="flex items-start gap-2 text-sm text-muted">
            <Store className="mt-0.5 size-4 shrink-0" aria-hidden /> <span>{offer.restaurantAddress} · <span className="num">{decimal(offer.distanceKm)} {tr("km")}</span> {tr("from you")}</span>
          </p>
          <p className="flex items-start gap-2 text-sm text-muted"><MapPin className="mt-0.5 size-4 shrink-0" aria-hidden /> {offer.dropoffAddress}</p>
          <p className="num flex items-center gap-2 text-sm font-medium">
            {offer.cashToCollectMinor > 0
              ? <><Banknote className="size-4" aria-hidden /> {tr("Cash: collect")} {money(offer.cashToCollectMinor)}</>
              : <><CreditCard className="size-4" aria-hidden /> {tr("Paid by card")}</>}
          </p>
        </div>
        <p className="flex size-20 shrink-0 flex-col items-center justify-center rounded-full bg-surface-2 text-center ring-1 ring-inset ring-line" aria-live="polite">
          <span className={`num block text-[32px] font-bold leading-none ${left <= 10 ? "text-danger" : ""}`}>{left}</span>
          <span className="mt-1 text-[11px] text-muted">{tr("seconds")}</span>
        </p>
      </div>
      {(accept.error || decline.error) && <div className="mt-4"><ErrorBox>{errorMessage(accept.error ?? decline.error)}</ErrorBox></div>}
      <div className="mt-6 flex gap-2">
        <Button size="lg" className="flex-1" loading={accept.isPending} disabled={busy || left === 0} onClick={() => accept.mutate()}>
          <Check className="size-5" aria-hidden /> {tr("Accept")}
        </Button>
        <Button variant="secondary" size="lg" className="flex-1" loading={decline.isPending} disabled={busy || left === 0}
          onClick={() => decline.mutate()}>
          <X className="size-5" aria-hidden /> {tr("Decline")}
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

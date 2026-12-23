import { tr } from "../../i18n";
import { BellRing, Volume2, VolumeX } from "lucide-react";
import { Link, Outlet, useLocation } from "react-router";
import { useAuth } from "../../auth/AuthContext";
import { Button } from "../../components/ui";
import { useKitchenAlerts } from "./useKitchenAlerts";

/** Wraps every staff page, so a new order is noticed on the Stop list and Today pages too. */
export function StaffLayout() {
  const { user } = useAuth();
  const alerts = useKitchenAlerts(user!.restaurantId!);
  const onQueue = useLocation().pathname === "/kitchen";

  return (
    <>
      <div className="-mt-4 mb-6 flex flex-wrap items-center justify-end gap-2 md:-mt-6">
        {alerts.waiting > 0 && (
          <div role="alert" className="notice enter mr-auto flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-full bg-ink py-2 pl-4 pr-2 text-sm font-semibold text-on-dark">
            <BellRing className="size-4 motion-safe:animate-bounce" aria-hidden />
            <span className="num">{alerts.waiting === 1 ? tr("1 new order waiting") : tr("{{v0}} new orders waiting", { v0: alerts.waiting })}</span>
            {!onQueue && (
              <Link to="/kitchen" className="rounded-full bg-on-dark px-4 py-1 text-ink transition-colors hover:bg-action-tint">{tr("Open the queue")}</Link>
            )}
          </div>
        )}
        {alerts.soundBlocked && (
          <span className="text-[13px] text-muted">{tr("The browser blocked the sound: click anywhere to enable it")}</span>
        )}
        <Button variant={alerts.soundOn ? "ink" : "secondary"} size="sm" aria-pressed={alerts.soundOn}
          onClick={() => void alerts.toggleSound()}>
          {alerts.soundOn ? <><Volume2 className="size-4" aria-hidden /> {tr("Sound on")}</> : <><VolumeX className="size-4" aria-hidden /> {tr("Sound off")}</>}
        </Button>
      </div>
      <Outlet />
    </>
  );
}

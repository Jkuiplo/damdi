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
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        {alerts.waiting > 0 && (
          <div role="alert" className="mr-auto flex items-center gap-2 rounded-xl bg-accent px-3 py-2 text-sm font-bold text-white">
            <BellRing className="size-4 motion-safe:animate-bounce" />
            {alerts.waiting} new order{alerts.waiting > 1 ? "s" : ""} waiting
            {!onQueue && <Link to="/kitchen" className="underline">Open the queue</Link>}
          </div>
        )}
        {alerts.soundBlocked && (
          <span className="text-xs text-ink-muted">The browser blocked the sound: click anywhere to enable it</span>
        )}
        <Button variant="secondary" className="py-1.5 text-sm" aria-pressed={alerts.soundOn} onClick={() => void alerts.toggleSound()}>
          {alerts.soundOn ? <><Volume2 className="size-4" /> Sound on</> : <><VolumeX className="size-4" /> Sound off</>}
        </Button>
      </div>
      <Outlet />
    </>
  );
}

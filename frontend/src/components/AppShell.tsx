import { Language } from "./Language";
import { tr } from "../i18n";
import { NavLink, Outlet, useNavigate } from "react-router";
import { BarChart3, Bike, BookOpen, Headset, Inbox, ChefHat, CircleUserRound, LayoutDashboard, ListX, LogOut, Receipt, ScrollText, ShoppingBag, Store, Users, UtensilsCrossed } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { myOrders } from "../api/endpoints";
import { statusLabel } from "./StatusBadge";
import type { Role } from "../api/types";
import { homeFor, useAuth } from "../auth/AuthContext";
import { useCart } from "../cart/CartContext";
import { APP_NAME } from "../config";
import { useDark } from "../lib/theme";
import { IconButton } from "./ui";
import { CourierAlertBadge } from "../features/admin/CourierAlerts";
import { NewRequestsBadge } from "../features/admin/NewRequestsBadge";
import { SupportChat } from "../features/support/SupportChat";
import { SupportWaitingBadge } from "../features/support/SupportWaitingBadge";

interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  badge?: ReactNode;
}

const NAV: Record<Role, NavItem[]> = {
  CUSTOMER: [
    { to: "/restaurants", label: tr("Restaurants"), icon: <UtensilsCrossed /> },
    { to: "/orders", label: tr("My orders"), icon: <Receipt /> },
  ],
  COURIER: [
    { to: "/courier", label: tr("Deliveries"), icon: <Bike /> },
    { to: "/courier/stats", label: tr("Statistics"), icon: <BarChart3 /> },
  ],
  RESTAURANT_STAFF: [
    { to: "/kitchen", label: tr("Order queue"), icon: <ChefHat /> },
    { to: "/kitchen/today", label: tr("Today"), icon: <BarChart3 /> },
    { to: "/kitchen/stop-list", label: tr("Stop list"), icon: <ListX /> },
  ],
  RESTAURANT_OWNER: [
    { to: "/owner", label: tr("Analytics"), icon: <BarChart3 /> },
    { to: "/owner/restaurant", label: tr("Restaurant"), icon: <Store /> },
    { to: "/owner/menu", label: tr("Menu"), icon: <BookOpen /> },
  ],
  ADMIN: [
    { to: "/admin", label: tr("Dashboard"), icon: <LayoutDashboard /> },
    { to: "/admin/orders", label: tr("Orders"), icon: <Receipt />, badge: <CourierAlertBadge /> },
    { to: "/admin/restaurants", label: tr("Restaurants"), icon: <Store /> },
    { to: "/admin/couriers", label: tr("Couriers"), icon: <Bike /> },
    { to: "/admin/users", label: tr("Users"), icon: <Users /> },
    { to: "/admin/support", label: tr("Support"), icon: <Headset />, badge: <SupportWaitingBadge /> },
    { to: "/admin/requests", label: tr("Requests"), icon: <Inbox />, badge: <NewRequestsBadge /> },
    { to: "/admin/audit", label: tr("Audit log"), icon: <ScrollText /> },
  ],
};

export function Logo({ compact = false }: { compact?: boolean }) {
  // compact: just the mark on phones, the full wordmark from sm up
  const theme = useDark() ? "-dark" : "";
  return (
    <span className="flex items-center">
      <img src={`/logo${theme}.svg`} alt={APP_NAME} width={129} height={36} className={`h-9 w-auto ${compact ? "max-sm:hidden" : ""}`} />
      {compact && <img src={`/logo-mark${theme}.svg`} alt={APP_NAME} width={36} height={36} className="h-9 w-auto sm:hidden" />}
    </span>
  );
}

/** Content width and side padding, shared by the header and the pages. */
export const CONTAINER = "mx-auto w-full max-w-[1240px] px-4 md:px-8";

function ConnectionBanner() {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);
  return online ? null : <div role="alert" className="notice bg-danger p-2 text-center text-on-dark">{tr("Offline · waiting for connection")}</div>;
}

function OrderUpdates() {
  const { data } = useQuery({ queryKey: ["my-orders"], queryFn: myOrders, refetchInterval: 8000 });
  const last = useRef(new Map<string, string>());
  const [notice, setNotice] = useState<{ id: string; text: string }>();
  useEffect(() => {
    if (!data) return;
    const changed = data.find(order => last.current.has(order.id) && last.current.get(order.id) !== order.status);
    last.current = new Map(data.map(order => [order.id, order.status]));
    if (changed) setNotice({ id: changed.id, text: changed.restaurantName + " · " + statusLabel[changed.status] });
  }, [data]);
  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(undefined), 6000);
    return () => clearTimeout(timeout);
  }, [notice]);
  return notice ? <div role="status" className="notice bg-ink p-2 text-center text-on-dark">
    <NavLink to={`/orders/${notice.id}`} onClick={() => setNotice(undefined)}>{notice.text} →</NavLink>
  </div> : null;
}

export function AppShell() {
  const { user, signOut } = useAuth();
  const cart = useCart();
  const navigate = useNavigate();
  const header = useRef<HTMLElement>(null);
  // sticky bars below the header (menu categories) and anchor scrolling need its real height
  useEffect(() => {
    const el = header.current;
    if (!el) return;
    const set = () => document.documentElement.style.setProperty("--header-h", `${el.offsetHeight}px`);
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  if (!user) return null; // RequireAuth redirects before this renders
  const items = NAV[user.role];
  // many sections (admin): a side menu on wide screens, a scrollable row on phones.
  // A few: next to the logo on wide screens, a tab bar at the bottom on phones.
  const side = items.length > 4;
  const logOut = () => signOut("manual"); // RequireAuth then sends the user to the start page

  return (
    <div className="flex min-h-full flex-col">
      <header ref={header} className="glass-bar sticky top-0 z-30">
        <ConnectionBanner />
        {user.role === "CUSTOMER" && <OrderUpdates key={user.id} />}
        <div className={`${CONTAINER} flex h-16 items-center gap-8`}>
          <NavLink to={homeFor(user.role)} aria-label={tr("{{v0}} home", { v0: APP_NAME })} className="logo-link">
            <Logo compact />
          </NavLink>
          {!side && <nav className="hidden gap-6 self-stretch lg:flex" aria-label={tr("Main")}>
            {items.map((i) => (
              <NavLink key={i.to} to={i.to} end className={({ isActive }) => `flex items-center gap-2 border-b-2 border-t-2 border-t-transparent text-[15px] font-medium transition-colors ${
                isActive ? "border-b-ink text-ink" : "border-b-transparent text-muted hover:text-ink"}`}>
                {i.label}{i.badge}
              </NavLink>
            ))}
          </nav>}
          <div className="ml-auto flex items-center gap-2">
            <span className="max-lg:hidden"><Language /></span>
            {user.role === "CUSTOMER" && (
              <button
                onClick={() => navigate("/cart")}
                className={`btn btn-sm px-4 ${cart.count > 0 ? "btn-primary" : "btn-secondary"}`}
                aria-label={tr("Cart, {{v0}} items", { v0: cart.count })}
              >
                <ShoppingBag className="size-4" aria-hidden />
                <span className="hidden sm:inline">{tr("Cart")}</span>
                {cart.count > 0 && <span className="num">{cart.count}</span>}
              </button>
            )}
            <NavLink to="/account" aria-label={tr("Account")} title={tr("Account")}
              className={({ isActive }) => `flex min-h-11 items-center gap-2 rounded-xl px-2 transition-colors hover:bg-line-soft ${
                side ? "" : "max-lg:hidden"} ${isActive ? "text-link" : "text-ink"}`}>
              <CircleUserRound className="size-5" aria-hidden />
              <span className="hidden max-w-40 truncate text-[15px] font-medium sm:block">{user.fullName}</span>
            </NavLink>
            <IconButton label={tr("Log out")} onClick={logOut} tooltipSide="bottom" className="max-lg:hidden">
              <LogOut className="size-5" aria-hidden />
            </IconButton>
          </div>
        </div>
        {side && (
          <nav className="tabs px-4 md:px-8 lg:hidden" aria-label={tr("Sections")}>
            {items.map((i) => <NavLink key={i.to} to={i.to} end className="chip">{i.label}{i.badge}</NavLink>)}
          </nav>
        )}
      </header>
      <div className={`${CONTAINER} flex flex-1 gap-10`}>
        {side && (
          <nav className="sticky top-[calc(var(--header-h,64px)+24px)] hidden w-50 shrink-0 flex-col gap-0.5 self-start pt-6 lg:flex" aria-label={tr("Main")}>
            {items.map((i) => (
              <NavLink key={i.to} to={i.to} end className={({ isActive }) => `-ml-3 flex min-h-11 items-center justify-between gap-2 rounded-[10px] px-3 text-[15px] transition-colors ${
                isActive ? "bg-surface-2 font-semibold" : "hover:bg-surface-2"}`}>
                {i.label}{i.badge}
              </NavLink>
            ))}
          </nav>
        )}
        <main className={`min-w-0 flex-1 pt-6 md:pt-8 ${side ? "pb-16" : "pb-28 lg:pb-24"}`}>
          <Outlet />
        </main>
      </div>
      {/* phones: the tab bar. On wide screens only the support button remains, floating (see SupportChat) */}
      {!side && (
        <nav aria-label={tr("Sections")}
          className="fixed inset-x-0 bottom-0 z-30 grid auto-cols-fr grid-flow-col border-t border-line-soft bg-bg pb-[env(safe-area-inset-bottom)] lg:contents">
          {items.map((i) => <BottomTab key={i.to} item={i} />)}
          {user.role === "CUSTOMER" && <SupportChat />}
          <BottomTab item={{ to: "/account", label: tr("Account"), icon: <CircleUserRound /> }} />
        </nav>
      )}
    </div>
  );
}

/** One tab of the phone's bottom bar: icon over a short label. */
const BOTTOM_TAB = "relative flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 px-1 text-center text-xs font-medium leading-tight [&>svg]:size-5.5 [&>svg]:shrink-0 [&>svg]:stroke-[1.75]";

function BottomTab({ item }: { item: NavItem }) {
  return (
    <NavLink to={item.to} end className={({ isActive }) => `${BOTTOM_TAB} lg:hidden ${isActive ? "text-link" : "text-muted"}`}>
      {item.icon}
      <span className="line-clamp-2 max-w-full">{item.label}</span>
    </NavLink>
  );
}

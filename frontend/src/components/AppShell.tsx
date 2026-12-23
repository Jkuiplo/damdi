import { Language } from "./Language";
import { roleName, tr } from "../i18n";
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
    { to: "/restaurants", label: tr("Restaurants"), icon: <UtensilsCrossed className="size-4" /> },
    { to: "/orders", label: tr("My orders"), icon: <Receipt className="size-4" /> },
  ],
  COURIER: [{ to: "/courier", label: tr("Deliveries"), icon: <Bike className="size-4" /> }],
  RESTAURANT_STAFF: [
    { to: "/kitchen", label: tr("Order queue"), icon: <ChefHat className="size-4" /> },
    { to: "/kitchen/today", label: tr("Today"), icon: <BarChart3 className="size-4" /> },
    { to: "/kitchen/stop-list", label: tr("Stop list"), icon: <ListX className="size-4" /> },
  ],
  RESTAURANT_OWNER: [
    { to: "/owner", label: tr("Analytics"), icon: <BarChart3 className="size-4" /> },
    { to: "/owner/restaurant", label: tr("Restaurant"), icon: <Store className="size-4" /> },
    { to: "/owner/menu", label: tr("Menu"), icon: <BookOpen className="size-4" /> },
  ],
  ADMIN: [
    { to: "/admin", label: tr("Dashboard"), icon: <LayoutDashboard className="size-4" /> },
    { to: "/admin/orders", label: tr("Orders"), icon: <Receipt className="size-4" />, badge: <CourierAlertBadge /> },
    { to: "/admin/restaurants", label: tr("Restaurants"), icon: <Store className="size-4" /> },
    { to: "/admin/couriers", label: tr("Couriers"), icon: <Bike className="size-4" /> },
    { to: "/admin/users", label: tr("Users"), icon: <Users className="size-4" /> },
    { to: "/admin/support", label: tr("Support"), icon: <Headset className="size-4" />, badge: <SupportWaitingBadge /> },
    { to: "/admin/requests", label: tr("Requests"), icon: <Inbox className="size-4" />, badge: <NewRequestsBadge /> },
    { to: "/admin/audit", label: tr("Audit log"), icon: <ScrollText className="size-4" /> },
  ],
};

export function Logo({ compact = false }: { compact?: boolean }) {
  // compact: just the mark on phones, the full wordmark from sm up
  return (
    <span className="brand-logo flex items-center">
      <img src="/logo.png" alt={APP_NAME} width={154} height={36} className={`h-9 w-auto ${compact ? "max-sm:hidden" : ""}`} />
      {compact && <img src="/logo-mark.png" alt={APP_NAME} width={37} height={36} className="h-9 w-auto sm:hidden" />}
    </span>
  );
}

/** Content width and side padding, shared by the header and the pages. */
export const CONTAINER = "mx-auto w-full max-w-[1240px] px-4 md:px-8";

/** One layout for every role: a glass bar on top, content (and maps) flow below it. */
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
  // many sections (admin) always get their own row; a few fit next to the logo on wide screens
  const inline = items.length <= 4;
  const logOut = () => signOut("manual"); // RequireAuth then sends the user to the start page

  return (
    <div className="flex min-h-full flex-col">
      <header ref={header} className="glass-bar sticky top-0 z-30">
        <ConnectionBanner />
        {user.role === "CUSTOMER" && <OrderUpdates key={user.id} />}
        <div className={`${CONTAINER} flex h-16 items-center gap-4`}>
          <NavLink to={homeFor(user.role)} aria-label={tr("{{v0}} home", { v0: APP_NAME })} className="logo-link">
            <Logo compact />
          </NavLink>
          {inline && <nav className="hidden gap-1 lg:flex" aria-label={tr("Main")}>
            {items.map((i) => <NavTab key={i.to} item={i} />)}
          </nav>}
          <div className="ml-auto flex items-center gap-2">
            <Language />
            {user.role === "CUSTOMER" && (
              <button
                onClick={() => navigate("/cart")}
                className="btn btn-primary btn-sm gap-2 pl-4 pr-3"
                aria-label={tr("Cart, {{v0}} items", { v0: cart.count })}
              >
                <ShoppingBag className="size-4" aria-hidden />
                <span className="hidden sm:inline">{tr("Cart")}</span>
                {cart.count > 0 && (
                  <span className="num inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-surface px-2 text-xs font-bold text-action">
                    {cart.count}
                  </span>
                )}
              </button>
            )}
            <NavLink to="/account" aria-label={tr("Account")} title={tr("Account")}
              className={({ isActive }) => `flex min-h-11 items-center gap-2 rounded-full py-1 pl-1 pr-1 transition-colors sm:pl-3 ${
                isActive ? "bg-ink text-on-dark" : "text-ink hover:bg-line-soft"}`}>
              <span className="hidden text-right sm:block">
                <span className="block max-w-40 truncate text-sm font-semibold leading-tight">{user.fullName}</span>
                <span className="block text-xs font-medium leading-tight">{roleName(user.role)}</span>
              </span>
              <CircleUserRound className="size-9 p-2" aria-hidden />
            </NavLink>
            <IconButton label={tr("Log out")} onClick={logOut} tooltipSide="bottom">
              <LogOut className="size-5" aria-hidden />
            </IconButton>
          </div>
        </div>
        {/* narrow screens: nav as a scrollable row under the bar */}
        {items.length > 1 && (
          <nav className={`${CONTAINER} flex gap-1 overflow-x-auto pb-2 [scrollbar-width:none] ${inline ? "lg:hidden" : ""}`} aria-label={tr("Sections")}>
            {items.map((i) => <NavTab key={i.to} item={i} />)}
          </nav>
        )}
      </header>
      <main className={`${CONTAINER} flex-1 pb-24 pt-8 md:pt-12`}>
        <Outlet />
      </main>
      {user.role === "CUSTOMER" && <SupportChat />}
    </div>
  );
}

function NavTab({ item }: { item: NavItem }) {
  return (
    <NavLink
      to={item.to}
      end
      className={({ isActive }) =>
        `flex min-h-10 pointer-coarse:min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors duration-200 active:scale-[.96] ${
          isActive ? "bg-ink text-on-dark" : "text-ink hover:bg-line-soft"
        }`
      }
    >
      {item.icon}
      {item.label}
      {item.badge}
    </NavLink>
  );
}

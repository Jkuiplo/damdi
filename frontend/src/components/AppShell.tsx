import { NavLink, Outlet, useNavigate } from "react-router";
import { BarChart3, Bike, BookOpen, Headset, Inbox, ChefHat, CircleUserRound, LayoutDashboard, ListX, LogOut, Receipt, ScrollText, ShoppingBag, Store, Users, UtensilsCrossed } from "lucide-react";
import type { ReactNode } from "react";
import type { Role } from "../api/types";
import { homeFor, useAuth } from "../auth/AuthContext";
import { useCart } from "../cart/CartContext";
import { APP_NAME } from "../config";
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
    { to: "/restaurants", label: "Restaurants", icon: <UtensilsCrossed className="size-4" /> },
    { to: "/orders", label: "My orders", icon: <Receipt className="size-4" /> },
  ],
  COURIER: [{ to: "/courier", label: "Deliveries", icon: <Bike className="size-4" /> }],
  RESTAURANT_STAFF: [
    { to: "/kitchen", label: "Order queue", icon: <ChefHat className="size-4" /> },
    { to: "/kitchen/today", label: "Today", icon: <BarChart3 className="size-4" /> },
    { to: "/kitchen/stop-list", label: "Stop list", icon: <ListX className="size-4" /> },
  ],
  RESTAURANT_OWNER: [
    { to: "/owner", label: "Analytics", icon: <BarChart3 className="size-4" /> },
    { to: "/owner/restaurant", label: "Restaurant", icon: <Store className="size-4" /> },
    { to: "/owner/menu", label: "Menu", icon: <BookOpen className="size-4" /> },
  ],
  ADMIN: [
    { to: "/admin", label: "Dashboard", icon: <LayoutDashboard className="size-4" /> },
    { to: "/admin/orders", label: "Orders", icon: <Receipt className="size-4" /> },
    { to: "/admin/restaurants", label: "Restaurants", icon: <Store className="size-4" /> },
    { to: "/admin/couriers", label: "Couriers", icon: <Bike className="size-4" /> },
    { to: "/admin/users", label: "Users", icon: <Users className="size-4" /> },
    { to: "/admin/support", label: "Support", icon: <Headset className="size-4" />, badge: <SupportWaitingBadge /> },
    { to: "/admin/requests", label: "Requests", icon: <Inbox className="size-4" />, badge: <NewRequestsBadge /> },
    { to: "/admin/audit", label: "Audit log", icon: <ScrollText className="size-4" /> },
  ],
};

export function Logo() {
  return (
    <span className="flex items-center gap-2 text-xl font-extrabold tracking-tight">
      <span className="relative flex size-8 items-center justify-center rounded-xl bg-primary text-ink">
        d<span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-accent" />
      </span>
      {APP_NAME}
    </span>
  );
}

/** One layout for every role: the navbar is a normal block, content (and maps) flow below it. */
export function AppShell() {
  const { user, signOut } = useAuth();
  const cart = useCart();
  const navigate = useNavigate();
  if (!user) return null; // RequireAuth redirects before this renders
  const items = NAV[user.role];
  const logOut = () => signOut("manual"); // RequireAuth then sends the user to the start page

  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
          <NavLink to={homeFor(user.role)} aria-label={`${APP_NAME} home`}><Logo /></NavLink>
          <nav className="hidden gap-1 md:flex">
            {items.map((i) => <NavTab key={i.to} item={i} />)}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {user.role === "CUSTOMER" && (
              <button
                onClick={() => navigate("/cart")}
                className="relative flex items-center gap-2 rounded-xl bg-primary px-3 py-2 text-sm font-semibold text-ink"
                aria-label={`Cart, ${cart.count} items`}
              >
                <ShoppingBag className="size-4" />
                <span className="hidden sm:inline">Cart</span>
                {cart.count > 0 && (
                  <span className="rounded-full bg-ink px-1.5 text-xs text-white">{cart.count}</span>
                )}
              </button>
            )}
            <NavLink to="/account" aria-label="Account" title="Account"
              className="flex items-center gap-2 rounded-xl px-2 py-1 hover:bg-primary-soft">
              <span className="hidden text-right sm:block">
                <span className="block text-sm font-semibold leading-tight">{user.fullName}</span>
                <span className="block text-xs text-ink-muted">{user.role.replace("_", " ").toLowerCase()}</span>
              </span>
              <CircleUserRound className="size-5 text-ink-muted" />
            </NavLink>
            <button onClick={logOut} className="rounded-xl p-2 text-ink-muted hover:bg-primary-soft hover:text-ink"
              aria-label="Log out" title="Log out">
              <LogOut className="size-5" />
            </button>
          </div>
        </div>
        {/* mobile: nav as a scrollable row under the bar */}
        {items.length > 1 && (
          <nav className="flex gap-1 overflow-x-auto px-3 pb-2 md:hidden">
            {items.map((i) => <NavTab key={i.to} item={i} />)}
          </nav>
        )}
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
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
        `flex shrink-0 items-center gap-2 rounded-xl px-3 py-2 text-sm font-medium transition ${
          isActive ? "bg-primary-soft text-ink" : "text-ink-muted hover:text-ink hover:bg-primary-soft/60"
        }`
      }
    >
      {item.icon}
      {item.label}
      {item.badge}
    </NavLink>
  );
}

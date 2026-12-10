import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import type { ReactNode } from "react";
import { listAudit, listRestaurantAudit, listUsers } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { AuditAction, RestaurantAuditAction } from "../../api/types";
import { Button, Card, EmptyState, ErrorBox, Input, PageHeader, Select, Spinner } from "../../components/ui";
import { dateTime, money, shortId } from "../../lib/format";

const ACTIONS: Record<AuditAction, string> = {
  USER_CREATED: "User created",
  USER_UPDATED: "User edited",
  USER_BLOCKED: "User blocked",
  USER_UNBLOCKED: "User unblocked",
  PASSWORD_RESET: "Password reset by admin",
  PROFILE_UPDATED: "Profile edited",
  PASSWORD_CHANGED: "Password changed",
  ACCOUNT_LOCKED: "Locked: too many wrong passwords",
  ORDER_CANCELLED: "Order cancelled",
  ORDER_FORCE_STATUS: "Order status overridden",
  ORDER_COURIER_REASSIGNED: "Courier changed by admin",
  PARTNER_REQUEST_STATUS_CHANGED: "Partner request handled",
};

const RESTAURANT_ACTIONS: Record<RestaurantAuditAction, string> = {
  RESTAURANT_CREATED: "Restaurant created",
  RESTAURANT_UPDATED: "Restaurant edited",
  RESTAURANT_ACTIVATED: "Restaurant activated",
  RESTAURANT_DEACTIVATED: "Restaurant deactivated",
  RESTAURANT_PAUSED: "Orders paused",
  RESTAURANT_RESUMED: "Orders resumed",
  OPENING_HOURS_CHANGED: "Opening hours changed",
  CATEGORY_CREATED: "Category added",
  CATEGORY_UPDATED: "Category edited",
  CATEGORY_DELETED: "Category deleted",
  ITEM_CREATED: "Dish added",
  ITEM_UPDATED: "Dish edited",
  ITEM_DELETED: "Dish deleted",
  ITEM_SOLD_OUT: "Dish sold out",
  ITEM_BACK_IN_STOCK: "Dish back in stock",
  IMAGE_CHANGED: "Picture changed",
  IMAGE_REMOVED: "Picture removed",
};

const FIELD_NAMES: Record<string, string> = {
  fullName: "name", phone: "phone", restaurantId: "restaurant", avgPrepMinutes: "preparation time", imageUrl: "picture",
};

/** One table row, whichever service the entry came from. */
type Row = {
  id: string; at: string; actorRole: string; actorName: string | null; action: string;
  about: ReactNode; details: Record<string, unknown>;
};

/**
 * Who did what, newest first. The filters live in the URL, so "History" on the Users page
 * can link straight to one user's entries (?targetId=...).
 */
export function AdminAuditPage() {
  const [params, setParams] = useSearchParams();
  // two logs: accounts and orders (order-service), restaurants and menus (restaurant-service)
  const source = params.get("source") === "restaurants" ? "restaurants" : "accounts";
  const filter = {
    action: params.get("action") ?? "",
    targetType: params.get("targetType") ?? "",
    targetId: params.get("targetId") ?? "",
    restaurantId: params.get("restaurantId") ?? "",
    from: params.get("from") ?? "",
    to: params.get("to") ?? "",
    page: Number(params.get("page") ?? 0),
  };
  /** Changes some filters in one go; any change except paging starts again at the first page. */
  const update = (changes: Record<string, string>) => {
    const next = new URLSearchParams(params);
    Object.entries(changes).forEach(([key, value]) => { if (value) next.set(key, value); else next.delete(key); });
    if (!("page" in changes)) next.delete("page");
    setParams(next);
  };
  const set = (key: string, value: string) => update({ [key]: value });
  // Another log: its actions and target types mean nothing here, so start clean.
  const switchSource = (to: string) => setParams(to === "restaurants" ? { source: to } : {});

  const accounts = useQuery({ queryKey: ["audit", filter], queryFn: () => listAudit(filter), enabled: source === "accounts" });
  const restaurants = useQuery({
    queryKey: ["restaurant-audit", filter], queryFn: () => listRestaurantAudit(filter), enabled: source === "restaurants",
  });
  // restaurant-service has no users table: names come from the admin's user list
  const users = useQuery({ queryKey: ["users", "all"], queryFn: () => listUsers(), enabled: source === "restaurants" });
  const names = new Map((users.data ?? []).map((u) => [u.id, u.fullName]));

  const query = source === "accounts" ? accounts : restaurants;
  const page = query.data;
  const rows: Row[] = source === "accounts"
    ? (accounts.data?.content ?? []).map((e) => ({
        id: e.id, at: e.at, actorRole: e.actorRole, actorName: e.actorName, action: ACTIONS[e.action] ?? e.action,
        details: e.details,
        about: (
          <button className="rounded-md text-left underline-offset-4 hover:underline pointer-coarse:min-h-11" title="Show only this" onClick={() => update({ targetType: e.targetType, targetId: e.targetId })}>
            {e.targetType === "USER" ? (e.targetName ?? "Deleted user")
              : e.targetType === "PARTNER_REQUEST" ? `Request #${shortId(e.targetId)}` : `Order #${shortId(e.targetId)}`}
          </button>
        ),
      }))
    : (restaurants.data?.content ?? []).map((e) => ({
        id: e.id, at: e.at, actorRole: e.actorRole, actorName: e.actorId ? names.get(e.actorId) ?? null : null,
        action: RESTAURANT_ACTIONS[e.action] ?? e.action, details: e.details,
        about: (
          <>
            {e.targetType !== "RESTAURANT" && (
              <button className="rounded-md text-left underline-offset-4 hover:underline pointer-coarse:min-h-11" title="Show only this" onClick={() => update({ targetType: e.targetType, targetId: e.targetId })}>
                {e.targetName}
              </button>
            )}
            {e.targetType !== "RESTAURANT" && <span className="text-muted"> · </span>}
            <button className="rounded-md text-left underline-offset-4 hover:underline pointer-coarse:min-h-11" title="Show only this restaurant" onClick={() => update({ restaurantId: e.restaurantId })}>
              {e.restaurantName ?? "Deleted restaurant"}
            </button>
          </>
        ),
      }));
  const actions: Record<string, string> = source === "accounts" ? ACTIONS : RESTAURANT_ACTIONS;
  const about: [string, string][] = source === "accounts"
    ? [["", "Users, orders, requests"], ["USER", "Users"], ["ORDER", "Orders"], ["PARTNER_REQUEST", "Partner requests"]]
    : [["", "Restaurants and menus"], ["RESTAURANT", "Restaurants"], ["CATEGORY", "Categories"], ["MENU_ITEM", "Dishes"]];

  return (
    <div>
      <PageHeader title="Audit log" subtitle="Who did what and when. Entries cannot be changed or deleted." />
      <div role="tablist" aria-label="Log" className="mb-6 flex flex-wrap gap-2">
        {[["accounts", "Accounts & orders"], ["restaurants", "Restaurants & menus"]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={source === id} onClick={() => switchSource(id)}
            className="chip font-semibold">
            {label}
          </button>
        ))}
      </div>
      <div className="mb-6 grid gap-2 sm:flex sm:flex-wrap sm:items-end">
        <Select aria-label="Action" value={filter.action} onChange={(e) => set("action", e.target.value)} className="sm:max-w-64">
          <option value="">All actions</option>
          {Object.entries(actions).map(([a, label]) => <option key={a} value={a}>{label}</option>)}
        </Select>
        <Select aria-label="About" value={filter.targetType} onChange={(e) => set("targetType", e.target.value)} className="sm:max-w-48">
          {about.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
        <Input aria-label="From" type="date" value={filter.from} onChange={(e) => set("from", e.target.value)} className="sm:max-w-44" />
        <Input aria-label="To" type="date" value={filter.to} onChange={(e) => set("to", e.target.value)} className="sm:max-w-44" />
        {filter.targetId && (
          <Button variant="ink" size="sm" onClick={() => set("targetId", "")}>One {filter.targetType === "ORDER" ? "order" : "item"} only ✕</Button>
        )}
        {filter.restaurantId && (
          <Button variant="ink" size="sm" onClick={() => set("restaurantId", "")}>One restaurant only ✕</Button>
        )}
      </div>
      {query.error && <ErrorBox>{errorMessage(query.error)}</ErrorBox>}
      {query.isLoading && <Spinner />}
      {page && page.content.length === 0 && <EmptyState title="Nothing logged for these filters" />}
      {page && page.content.length > 0 && (
        <Card className="overflow-x-auto p-2">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left">
              <tr>{["When", "Who", "What", "About", "Details"].map((h) => <th key={h} className="eyebrow px-4 py-3">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="row-hover border-t border-line-soft">
                  <td className="num whitespace-nowrap px-4 py-3 text-muted">{dateTime(e.at)}</td>
                  <td className="px-4 py-3">
                    {e.actorRole === "SYSTEM" ? <span className="text-muted">System</span> : (
                      <>{e.actorName ?? "Unknown user"} <span className="text-xs text-muted">{e.actorRole.replace("_", " ").toLowerCase()}</span></>
                    )}
                  </td>
                  <td className="px-4 py-3 font-semibold">{e.action}</td>
                  <td className="px-4 py-3">{e.about}</td>
                  <td className="px-4 py-3 text-muted">{details(e.details)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-line-soft px-4 pb-2 pt-4 text-sm text-muted">
            <span className="num">{page.totalElements} entries</span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={filter.page === 0} onClick={() => set("page", String(filter.page - 1))}>Newer</Button>
              <Button variant="secondary" size="sm" disabled={filter.page + 1 >= page.totalPages} onClick={() => set("page", String(filter.page + 1))}>Older</Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

/** The details object in words: field names, statuses, reasons, dish prices and hours. Never personal data. */
function details(d: Record<string, unknown>): string {
  const parts: string[] = [];
  if (Array.isArray(d.fields)) parts.push("changed " + d.fields.map((f) => FIELD_NAMES[String(f)] ?? f).join(", "));
  if (d.role) parts.push(`role ${String(d.role).replace("_", " ").toLowerCase()}`);
  if (d.from && d.to) parts.push(`${d.from} → ${d.to}`);
  if (d.reason) parts.push(`“${d.reason}”`);
  if (d.minutes) parts.push(`for ${d.minutes} min`);
  if (d.afterReset) parts.push("after a reset");
  if (typeof d.priceFrom === "number" && typeof d.priceTo === "number") parts.push(`${money(d.priceFrom)} → ${money(d.priceTo)}`);
  else if (typeof d.price === "number") parts.push(money(d.price));
  return parts.join(" · ") || "—";
}

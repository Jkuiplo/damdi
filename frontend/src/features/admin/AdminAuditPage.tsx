import { roleName, tr } from "../../i18n";
import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import type { ReactNode } from "react";
import { listAudit, listRestaurantAudit, listUsers } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { AuditAction, RestaurantAuditAction } from "../../api/types";
import { Button, Card, EmptyState, ErrorBox, Input, PageHeader, Select, Spinner } from "../../components/ui";
import { dateTime, money, shortId } from "../../lib/format";

const ACTIONS: Record<AuditAction, string> = {
  USER_CREATED: tr("User created"),
  USER_UPDATED: tr("User edited"),
  USER_BLOCKED: tr("User blocked"),
  USER_UNBLOCKED: tr("User unblocked"),
  PASSWORD_RESET: tr("Password reset by admin"),
  PROFILE_UPDATED: tr("Profile edited"),
  PASSWORD_CHANGED: tr("Password changed"),
  ACCOUNT_LOCKED: tr("Locked: too many wrong passwords"),
  ORDER_CANCELLED: tr("Order cancelled"),
  ORDER_FORCE_STATUS: tr("Order status overridden"),
  ORDER_COURIER_REASSIGNED: tr("Courier changed by admin"),
  PARTNER_REQUEST_STATUS_CHANGED: tr("Partner request handled"),
};

const RESTAURANT_ACTIONS: Record<RestaurantAuditAction, string> = {
  TRANSLATION_UPDATED: tr("Translation updated"),
  RESTAURANT_CREATED: tr("Restaurant created"),
  RESTAURANT_UPDATED: tr("Restaurant edited"),
  RESTAURANT_ACTIVATED: tr("Restaurant activated"),
  RESTAURANT_DEACTIVATED: tr("Restaurant deactivated"),
  RESTAURANT_PAUSED: tr("Orders paused"),
  RESTAURANT_RESUMED: tr("Orders resumed"),
  OPENING_HOURS_CHANGED: tr("Opening hours changed"),
  CATEGORY_CREATED: tr("Category added"),
  CATEGORY_UPDATED: tr("Category edited"),
  CATEGORY_DELETED: tr("Category deleted"),
  ITEM_CREATED: tr("Dish added"),
  ITEM_UPDATED: tr("Dish edited"),
  ITEM_DELETED: tr("Dish deleted"),
  ITEM_SOLD_OUT: tr("Dish sold out"),
  ITEM_BACK_IN_STOCK: tr("Dish back in stock"),
  IMAGE_CHANGED: tr("Picture changed"),
  IMAGE_REMOVED: tr("Picture removed"),
};

const FIELD_NAMES: Record<string, string> = {
  fullName: tr("name"), phone: tr("phone"), restaurantId: tr("restaurant"), avgPrepMinutes: tr("preparation time"), imageUrl: tr("picture"),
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
          <button className="rounded-md text-left underline-offset-4 hover:underline pointer-coarse:min-h-11" title={tr("Show only this")} onClick={() => update({ targetType: e.targetType, targetId: e.targetId })}>
            {e.targetType === "USER" ? (e.targetName ?? tr("Deleted user"))
              : e.targetType === "PARTNER_REQUEST" ? tr("Request #{{v0}}", { v0: shortId(e.targetId) }) : tr("Order #{{v0}}", { v0: shortId(e.targetId) })}
          </button>
        ),
      }))
    : (restaurants.data?.content ?? []).map((e) => ({
        id: e.id, at: e.at, actorRole: e.actorRole, actorName: e.actorId ? names.get(e.actorId) ?? null : null,
        action: RESTAURANT_ACTIONS[e.action] ?? e.action, details: e.details,
        about: (
          <>
            {e.targetType !== "RESTAURANT" && (
              <button className="rounded-md text-left underline-offset-4 hover:underline pointer-coarse:min-h-11" title={tr("Show only this")} onClick={() => update({ targetType: e.targetType, targetId: e.targetId })}>
                {e.targetName}
              </button>
            )}
            {e.targetType !== "RESTAURANT" && <span className="text-muted"> · </span>}
            <button className="rounded-md text-left underline-offset-4 hover:underline pointer-coarse:min-h-11" title={tr("Show only this restaurant")} onClick={() => update({ restaurantId: e.restaurantId })}>
              {e.restaurantName ?? tr("Deleted restaurant")}
            </button>
          </>
        ),
      }));
  const actions: Record<string, string> = source === "accounts" ? ACTIONS : RESTAURANT_ACTIONS;
  const about: [string, string][] = source === "accounts"
    ? [["", tr("Users, orders, requests")], ["USER", tr("Users")], ["ORDER", tr("Orders")], ["PARTNER_REQUEST", tr("Partner requests")]]
    : [["", tr("Restaurants and menus")], ["RESTAURANT", tr("Restaurants")], ["CATEGORY", tr("Categories")], ["MENU_ITEM", tr("Dishes")]];

  return (
    <div>
      <PageHeader title={tr("Audit log")} subtitle={tr("Who did what and when. Entries cannot be changed or deleted.")} />
      <div role="tablist" aria-label={tr("Log")} className="mb-6 flex flex-wrap gap-2">
        {[["accounts", tr("Accounts & orders")], ["restaurants", tr("Restaurants & menus")]].map(([id, label]) => (
          <button key={id} role="tab" aria-selected={source === id} onClick={() => switchSource(id)}
            className="chip font-semibold">
            {label}
          </button>
        ))}
      </div>
      <div className="mb-6 grid gap-2 sm:flex sm:flex-wrap sm:items-end">
        <Select aria-label={tr("Action")} value={filter.action} onChange={(e) => set("action", e.target.value)} className="sm:max-w-64">
          <option value="">{tr("All actions")}</option>
          {Object.entries(actions).map(([a, label]) => <option key={a} value={a}>{label}</option>)}
        </Select>
        <Select aria-label={tr("About")} value={filter.targetType} onChange={(e) => set("targetType", e.target.value)} className="sm:max-w-48">
          {about.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </Select>
        <Input aria-label={tr("From")} type="date" value={filter.from} onChange={(e) => set("from", e.target.value)} className="sm:max-w-44" />
        <Input aria-label={tr("To")} type="date" value={filter.to} onChange={(e) => set("to", e.target.value)} className="sm:max-w-44" />
        {filter.targetId && (
          <Button variant="ink" size="sm" onClick={() => set("targetId", "")}>{tr("One")} {filter.targetType === "ORDER" ? tr("order") : tr("item")} {tr("only ✕")}</Button>
        )}
        {filter.restaurantId && (
          <Button variant="ink" size="sm" onClick={() => set("restaurantId", "")}>{tr("One restaurant only ✕")}</Button>
        )}
      </div>
      {query.error && <ErrorBox>{errorMessage(query.error)}</ErrorBox>}
      {query.isLoading && <Spinner />}
      {page && page.content.length === 0 && <EmptyState title={tr("Nothing logged for these filters")} />}
      {page && page.content.length > 0 && (
        <Card className="overflow-x-auto p-2">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="text-left">
              <tr>{[tr("When"), tr("Who"), tr("What"), tr("About"), tr("Details")].map((h) => <th key={h} className="eyebrow px-4 py-3">{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <tr key={e.id} className="row-hover border-t border-line-soft">
                  <td className="num whitespace-nowrap px-4 py-3 text-muted">{dateTime(e.at)}</td>
                  <td className="px-4 py-3">
                    {e.actorRole === "SYSTEM" ? <span className="text-muted">{tr("System")}</span> : (
                      <>{e.actorName ?? tr("Unknown user")} <span className="text-xs text-muted">{roleName(e.actorRole)}</span></>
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
            <span className="num">{page.totalElements} {tr("entries")}</span>
            <div className="flex gap-2">
              <Button variant="secondary" size="sm" disabled={filter.page === 0} onClick={() => set("page", String(filter.page - 1))}>{tr("Newer")}</Button>
              <Button variant="secondary" size="sm" disabled={filter.page + 1 >= page.totalPages} onClick={() => set("page", String(filter.page + 1))}>{tr("Older")}</Button>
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
  if (Array.isArray(d.fields)) parts.push(tr("changed ") + d.fields.map((f) => FIELD_NAMES[String(f)] ?? f).join(", "));
  if (d.language) parts.push(String(d.language).toUpperCase());
  if (d.role) parts.push(tr("role {{v0}}", { v0: roleName(String(d.role)) }));
  if (d.from && d.to) parts.push(`${d.from} → ${d.to}`);
  if (d.reason) parts.push(`“${d.reason}”`);
  if (d.minutes) parts.push(tr("for {{v0}} min", { v0: d.minutes }));
  if (d.afterReset) parts.push(tr("after a reset"));
  if (typeof d.priceFrom === "number" && typeof d.priceTo === "number") parts.push(`${money(d.priceFrom)} → ${money(d.priceTo)}`);
  else if (typeof d.price === "number") parts.push(money(d.price));
  return parts.join(" · ") || "—";
}

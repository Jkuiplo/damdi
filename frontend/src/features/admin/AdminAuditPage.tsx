import { useQuery } from "@tanstack/react-query";
import { useSearchParams } from "react-router";
import { listAudit } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { AuditAction, AuditEntry } from "../../api/types";
import { Button, Card, EmptyState, ErrorBox, Input, PageHeader, Select, Spinner } from "../../components/ui";
import { dateTime, shortId } from "../../lib/format";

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
};

const FIELD_NAMES: Record<string, string> = { fullName: "name", phone: "phone", restaurantId: "restaurant" };

/**
 * Who did what, newest first. The filters live in the URL, so "History" on the Users page
 * can link straight to one user's entries (?targetId=...).
 */
export function AdminAuditPage() {
  const [params, setParams] = useSearchParams();
  const filter = {
    action: params.get("action") ?? "",
    targetType: params.get("targetType") ?? "",
    targetId: params.get("targetId") ?? "",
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
  const audit = useQuery({ queryKey: ["audit", filter], queryFn: () => listAudit(filter) });
  const page = audit.data;

  return (
    <div>
      <PageHeader title="Audit log" subtitle="Who did what and when. Entries cannot be changed or deleted." />
      <div className="mb-4 flex flex-wrap items-end gap-2">
        <Select aria-label="Action" value={filter.action} onChange={(e) => set("action", e.target.value)} className="sm:max-w-64">
          <option value="">All actions</option>
          {Object.entries(ACTIONS).map(([a, label]) => <option key={a} value={a}>{label}</option>)}
        </Select>
        <Select aria-label="About" value={filter.targetType} onChange={(e) => set("targetType", e.target.value)} className="sm:max-w-40">
          <option value="">Users and orders</option>
          <option value="USER">Users</option>
          <option value="ORDER">Orders</option>
        </Select>
        <Input aria-label="From" type="date" value={filter.from} onChange={(e) => set("from", e.target.value)} className="sm:max-w-44" />
        <Input aria-label="To" type="date" value={filter.to} onChange={(e) => set("to", e.target.value)} className="sm:max-w-44" />
        {filter.targetId && (
          <Button variant="secondary" onClick={() => set("targetId", "")}>One {filter.targetType === "ORDER" ? "order" : "item"} only ✕</Button>
        )}
      </div>
      {audit.error && <ErrorBox>{errorMessage(audit.error)}</ErrorBox>}
      {audit.isLoading && <Spinner />}
      {page && page.content.length === 0 && <EmptyState title="Nothing logged for these filters" />}
      {page && page.content.length > 0 && (
        <Card className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="border-b border-line text-left text-xs text-ink-muted">
              <tr>{["When", "Who", "What", "About", "Details"].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {page.content.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap px-4 py-3 text-ink-muted">{dateTime(e.at)}</td>
                  <td className="px-4 py-3">
                    {e.actorRole === "SYSTEM" ? <span className="text-ink-muted">System</span> : (
                      <>{e.actorName ?? "Deleted user"} <span className="text-xs text-ink-muted">{e.actorRole.replace("_", " ").toLowerCase()}</span></>
                    )}
                  </td>
                  <td className="px-4 py-3 font-semibold">{ACTIONS[e.action] ?? e.action}</td>
                  <td className="px-4 py-3">
                    <button className="hover:underline" title="Show only this"
                      onClick={() => update({ targetType: e.targetType, targetId: e.targetId })}>
                      {e.targetType === "USER" ? (e.targetName ?? "Deleted user") : `Order #${shortId(e.targetId)}`}
                    </button>
                  </td>
                  <td className="px-4 py-3 text-ink-muted">{details(e)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm text-ink-muted">
            <span>{page.totalElements} entries</span>
            <div className="flex gap-2">
              <Button variant="secondary" disabled={filter.page === 0} onClick={() => set("page", String(filter.page - 1))}>Newer</Button>
              <Button variant="secondary" disabled={filter.page + 1 >= page.totalPages} onClick={() => set("page", String(filter.page + 1))}>Older</Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}

/** The details object in words. It only ever holds field names, statuses, ids and reasons. */
function details(e: AuditEntry): string {
  const d = e.details;
  const parts: string[] = [];
  if (Array.isArray(d.fields)) parts.push("changed " + d.fields.map((f) => FIELD_NAMES[String(f)] ?? f).join(", "));
  if (d.role) parts.push(`role ${String(d.role).replace("_", " ").toLowerCase()}`);
  if (d.from && d.to) parts.push(`${d.from} → ${d.to}`);
  if (d.reason) parts.push(`“${d.reason}”`);
  if (d.minutes) parts.push(`for ${d.minutes} min`);
  if (d.afterReset) parts.push("after a reset");
  return parts.join(" · ") || "—";
}

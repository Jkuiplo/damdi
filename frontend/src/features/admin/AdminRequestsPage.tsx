import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Mail, Phone, Store, X } from "lucide-react";
import { partnerRequest, partnerRequests, updatePartnerRequest } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { PartnerRequest, PartnerRequestStatus } from "../../api/types";
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Spinner } from "../../components/ui";
import { dateTime } from "../../lib/format";

export const REQUEST_STATUS: Record<PartnerRequestStatus, string> = {
  NEW: "New", CONTACTED: "Contacted", CREATED: "Restaurant created", REJECTED: "Rejected",
};
const TABS: (PartnerRequestStatus | "")[] = ["NEW", "CONTACTED", "CREATED", "REJECTED", ""];

/** "Add your restaurant" requests from the landing page. */
export function AdminRequestsPage() {
  const [params, setParams] = useSearchParams();
  const status = (params.get("status") ?? "NEW") as PartnerRequestStatus | "";
  const page = Number(params.get("page") ?? 0);
  const selected = params.get("id");
  const list = useQuery({
    queryKey: ["partner-requests", status, page],
    queryFn: () => partnerRequests(status, page),
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v === null) next.delete(k); else next.set(k, v); }
    setParams(next);
  };

  return (
    <div>
      <PageHeader title="Partner requests" subtitle="Sent from the landing page: “Contact us / Add your restaurant”." />
      <div className="mb-4 flex flex-wrap gap-1 rounded-xl bg-white p-1 ring-1 ring-line" role="tablist">
        {TABS.map((t) => (
          <button key={t || "ALL"} role="tab" aria-selected={status === t} onClick={() => go({ status: t, page: null, id: null })}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${status === t ? "bg-primary-soft" : "text-ink-muted"}`}>
            {t ? REQUEST_STATUS[t] : "All"}
            {t && list.data && <span className="ml-1.5 text-xs text-ink-muted">{list.data.counts[t]}</span>}
          </button>
        ))}
      </div>
      {list.isLoading && <Spinner />}
      {list.error && <ErrorBox>{errorMessage(list.error)}</ErrorBox>}
      {list.data?.requests.content.length === 0 && <EmptyState title="Nothing here">New requests appear here by themselves.</EmptyState>}
      <div className="space-y-2">
        {list.data?.requests.content.map((r) => (
          <Card key={r.id} label={`Request from ${r.restaurantName}`} className="p-0">
            <button className="flex w-full flex-wrap items-center gap-3 p-4 text-left hover:bg-primary-soft/40" onClick={() => go({ id: r.id })}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{r.restaurantName} <span className="font-normal text-ink-muted">· {r.name}</span></p>
                <p className="truncate text-sm text-ink-muted">{r.message ?? "No message"}</p>
              </div>
              <StatusPill status={r.status} />
              <span className="text-xs text-ink-muted">{dateTime(r.createdAt)}</span>
            </button>
          </Card>
        ))}
      </div>
      {list.data && list.data.requests.totalPages > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-sm">
          <Button variant="secondary" disabled={page === 0} onClick={() => go({ page: String(page - 1) })}>Previous</Button>
          <span>Page {page + 1} / {list.data.requests.totalPages}</span>
          <Button variant="secondary" disabled={page + 1 >= list.data.requests.totalPages} onClick={() => go({ page: String(page + 1) })}>Next</Button>
        </div>
      )}
      {selected && <RequestDrawer id={selected} onClose={() => go({ id: null })} />}
    </div>
  );
}

function StatusPill({ status }: { status: PartnerRequestStatus }) {
  const color = { NEW: "bg-accent text-white", CONTACTED: "bg-primary-soft", CREATED: "bg-primary text-ink", REJECTED: "bg-bg text-ink-muted" }[status];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${color}`}>{REQUEST_STATUS[status]}</span>;
}

function RequestDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useQuery({ queryKey: ["partner-request", id], queryFn: () => partnerRequest(id) });
  return (
    <div className="fixed inset-0 z-30 flex justify-end bg-ink/30" onClick={onClose}>
      <aside className="h-full w-full max-w-lg overflow-y-auto bg-bg p-5 shadow-xl" onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal aria-label="Partner request">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-bold">{data?.restaurantName ?? "Request"}</h2>
          <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white" aria-label="Close"><X className="size-5" /></button>
        </div>
        {error && <ErrorBox>{errorMessage(error)}</ErrorBox>}
        {data ? <RequestDetails request={data} /> : !error && <Spinner />}
      </aside>
    </div>
  );
}

function RequestDetails({ request: r }: { request: PartnerRequest }) {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [note, setNote] = useState(r.note ?? "");
  const update = useMutation({
    mutationFn: (body: { status?: PartnerRequestStatus; note?: string }) => updatePartnerRequest(r.id, body),
    onSuccess: (saved) => {
      queryClient.setQueryData(["partner-request", r.id], saved);
      queryClient.invalidateQueries({ queryKey: ["partner-requests"] });
    },
  });
  const href = r.contactKind === "EMAIL" ? `mailto:${r.contact}` : `tel:${r.contact.replace(/[^+\d]/g, "")}`;
  const open = r.status !== "CREATED";

  return (
    <div className="space-y-4 text-sm">
      <Card className="space-y-1 p-4">
        <div className="flex items-center justify-between"><StatusPill status={r.status} /><span className="text-ink-muted">{dateTime(r.createdAt)}</span></div>
        <p><span className="text-ink-muted">From:</span> {r.name}</p>
        <p><a href={href} className="inline-flex items-center gap-1 font-semibold text-primary-dark hover:underline">
          {r.contactKind === "EMAIL" ? <Mail className="size-3.5" /> : <Phone className="size-3.5" />} {r.contact}</a></p>
        <p className="whitespace-pre-wrap pt-2">{r.message ?? <span className="text-ink-muted">No message</span>}</p>
        {r.handledByName && <p className="pt-2 text-xs text-ink-muted">Last handled by {r.handledByName}, {dateTime(r.updatedAt)}</p>}
        {r.restaurantId && (
          <p className="pt-2"><Link to={`/admin/restaurants/${r.restaurantId}`} className="inline-flex items-center gap-1 font-semibold text-primary-dark hover:underline">
            <Store className="size-3.5" /> Open the restaurant</Link></p>
        )}
      </Card>
      {update.error && <ErrorBox>{errorMessage(update.error)}</ErrorBox>}
      {open && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => navigate(`/admin/restaurants?fromRequest=${r.id}`)}><Store className="size-4" /> Create restaurant</Button>
          {r.status !== "CONTACTED" && <Button variant="secondary" loading={update.isPending && update.variables?.status === "CONTACTED"}
            onClick={() => update.mutate({ status: "CONTACTED" })}>Mark contacted</Button>}
          {r.status !== "REJECTED" && <Button variant="danger" loading={update.isPending && update.variables?.status === "REJECTED"}
            onClick={() => update.mutate({ status: "REJECTED" })}>Reject</Button>}
          {r.status !== "NEW" && <Button variant="ghost" onClick={() => update.mutate({ status: "NEW" })}>Back to new</Button>}
        </div>
      )}
      <Card className="p-4">
        <Field label="Note (only admins see it)">
          <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="e.g. called, sending the contract" />
        </Field>
        <Button variant="secondary" className="mt-2" disabled={note === (r.note ?? "")} loading={update.isPending && update.variables?.note !== undefined}
          onClick={() => update.mutate({ note })}>Save note</Button>
      </Card>
    </div>
  );
}

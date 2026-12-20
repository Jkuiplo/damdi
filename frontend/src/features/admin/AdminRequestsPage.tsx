import { tr } from "../../i18n";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Inbox, Mail, Phone, Store } from "lucide-react";
import { partnerRequest, partnerRequests, updatePartnerRequest } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { PartnerRequest, PartnerRequestStatus } from "../../api/types";
import { Overlay } from "../../components/Overlay";
import { Button, Card, EmptyState, ErrorBox, Field, Input, PageHeader, Pill, Spinner } from "../../components/ui";
import { dateTime } from "../../lib/format";

export const REQUEST_STATUS: Record<PartnerRequestStatus, string> = {
  NEW: tr("New"), CONTACTED: tr("Contacted"), CREATED: tr("Restaurant created"), REJECTED: tr("Rejected"),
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
      <PageHeader title={tr("Partner requests")} subtitle={tr("Sent from the landing page: “Contact us / Add your restaurant”.")} />
      <div className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0" role="tablist">
        {TABS.map((t) => (
          <button key={t || "ALL"} role="tab" aria-selected={status === t} onClick={() => go({ status: t, page: null, id: null })}
            className="chip font-semibold">
            {t ? REQUEST_STATUS[t] : tr("All")}
            {t && list.data && <span className="chip-count">{list.data.counts[t]}</span>}
          </button>
        ))}
      </div>
      {list.isLoading && <Spinner />}
      {list.error && <ErrorBox>{errorMessage(list.error)}</ErrorBox>}
      {list.data?.requests.content.length === 0 && <EmptyState icon={<Inbox />} title={tr("Nothing here")}>{tr("New requests appear here by themselves.")}</EmptyState>}
      <div className="space-y-3">
        {list.data?.requests.content.map((r) => (
          <Card key={r.id} label={tr("Request from {{v0}}", { v0: r.restaurantName })} className="card-link overflow-hidden p-0">
            <button className="row-hover flex w-full flex-wrap items-center gap-4 p-4 text-left focus-visible:-outline-offset-2 sm:px-6" onClick={() => go({ id: r.id })}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{r.restaurantName} <span className="font-normal text-muted">· {r.name}</span></p>
                <p className="mt-1 truncate text-sm text-muted">{r.message ?? tr("No message")}</p>
              </div>
              <StatusPill status={r.status} />
              <span className="num text-[13px] text-muted">{dateTime(r.createdAt)}</span>
            </button>
          </Card>
        ))}
      </div>
      {list.data && list.data.requests.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => go({ page: String(page - 1) })}>{tr("Previous")}</Button>
          <span className="num">{tr("Page")} {page + 1} / {list.data.requests.totalPages}</span>
          <Button variant="secondary" size="sm" disabled={page + 1 >= list.data.requests.totalPages} onClick={() => go({ page: String(page + 1) })}>{tr("Next")}</Button>
        </div>
      )}
      {selected && <RequestDrawer id={selected} onClose={() => go({ id: null })} />}
    </div>
  );
}

function StatusPill({ status }: { status: PartnerRequestStatus }) {
  const tone = ({ NEW: "ink", CONTACTED: "tint", CREATED: "action", REJECTED: "neutral" } as const)[status];
  return <Pill tone={tone}>{REQUEST_STATUS[status]}</Pill>;
}

function RequestDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useQuery({ queryKey: ["partner-request", id], queryFn: () => partnerRequest(id) });
  return (
    <Overlay title={data?.restaurantName ?? tr("Request")} label={tr("Partner request")} onClose={onClose}>
      <div className="px-4 pb-6 sm:px-6">
        {error && <ErrorBox>{errorMessage(error)}</ErrorBox>}
        {data ? <RequestDetails request={data} /> : !error && <Spinner />}
      </div>
    </Overlay>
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
    <div className="space-y-6 text-sm">
      <div className="inset space-y-2 p-4">
        <div className="flex items-center justify-between"><StatusPill status={r.status} /><span className="num text-muted">{dateTime(r.createdAt)}</span></div>
        <p><span className="text-muted">{tr("From:")}</span> {r.name}</p>
        <p><a href={href} className="btn btn-secondary btn-sm">
          {r.contactKind === "EMAIL" ? <Mail className="size-4" aria-hidden /> : <Phone className="size-4" aria-hidden />} {r.contact}</a></p>
        <p className="whitespace-pre-wrap pt-2 text-[15px]">{r.message ?? <span className="text-muted">{tr("No message")}</span>}</p>
        {r.handledByName && <p className="pt-2 text-[13px] text-muted">{tr("Last handled by")} {r.handledByName}, {dateTime(r.updatedAt)}</p>}
        {r.restaurantId && (
          <p className="pt-2"><Link to={`/admin/restaurants/${r.restaurantId}`} className="btn btn-secondary btn-sm">
            <Store className="size-4" aria-hidden /> {tr("Open the restaurant")}</Link></p>
        )}
      </div>
      {update.error && <ErrorBox>{errorMessage(update.error)}</ErrorBox>}
      {open && (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => navigate(`/admin/restaurants?fromRequest=${r.id}`)}><Store className="size-4" aria-hidden /> {tr("Create restaurant")}</Button>
          {r.status !== "CONTACTED" && <Button variant="secondary" loading={update.isPending && update.variables?.status === "CONTACTED"}
            onClick={() => update.mutate({ status: "CONTACTED" })}>{tr("Mark contacted")}</Button>}
          {r.status !== "REJECTED" && <Button variant="danger" loading={update.isPending && update.variables?.status === "REJECTED"}
            onClick={() => update.mutate({ status: "REJECTED" })}>{tr("Reject")}</Button>}
          {r.status !== "NEW" && <Button variant="ghost" onClick={() => update.mutate({ status: "NEW" })}>{tr("Back to new")}</Button>}
        </div>
      )}
      <Card className="p-4">
        <Field label={tr("Note (only admins see it)")}>
          <Input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder={tr("e.g. called, sending the contract")} />
        </Field>
        <Button variant="secondary" size="sm" className="mt-4" disabled={note === (r.note ?? "")} loading={update.isPending && update.variables?.note !== undefined}
          onClick={() => update.mutate({ note })}>{tr("Save note")}</Button>
      </Card>
    </div>
  );
}

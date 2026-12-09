import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, X } from "lucide-react";
import { adminSupportConversation, handBackSupport, replySupport, supportInbox } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { AdminSupportConversation, SupportStatus } from "../../api/types";
import { Button, Card, EmptyState, ErrorBox, PageHeader, Spinner } from "../../components/ui";
import { dateTime } from "../../lib/format";
import { MessageList } from "./MessageList";

export const SUPPORT_STATUS: Record<SupportStatus, string> = {
  NEEDS_HUMAN: "Needs operator", HUMAN: "With operator", BOT: "Bot",
};
const TABS: (SupportStatus | "")[] = ["", "NEEDS_HUMAN", "HUMAN", "BOT"];

/** Customer support conversations. Waiting ones first; the bot handles the rest. */
export function AdminSupportPage() {
  const [params, setParams] = useSearchParams();
  const status = (params.get("status") ?? "") as SupportStatus | "";
  const page = Number(params.get("page") ?? 0);
  const selected = params.get("id");
  const list = useQuery({
    queryKey: ["support", "inbox", status, page],
    queryFn: () => supportInbox(status, page),
    placeholderData: keepPreviousData,
    refetchInterval: 10_000,
  });
  const go = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(changes)) { if (v === null) next.delete(k); else next.set(k, v); }
    setParams(next);
  };

  return (
    <div>
      <PageHeader title="Support" subtitle="Customer chats. The assistant answers first and hands over when it can't help." />
      <div className="mb-4 flex flex-wrap gap-1 rounded-xl bg-white p-1 ring-1 ring-line" role="tablist">
        {TABS.map((t) => (
          <button key={t || "ALL"} role="tab" aria-selected={status === t} onClick={() => go({ status: t || null, page: null, id: null })}
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${status === t ? "bg-primary-soft" : "text-ink-muted"}`}>
            {t ? SUPPORT_STATUS[t] : "All"}
            {t && list.data && <span className="ml-1.5 text-xs text-ink-muted">{list.data.counts[t]}</span>}
          </button>
        ))}
      </div>
      {list.isLoading && <Spinner />}
      {list.error && <ErrorBox>{errorMessage(list.error)}</ErrorBox>}
      {list.data?.conversations.content.length === 0 && <EmptyState title="No conversations">Customer chats appear here by themselves.</EmptyState>}
      <div className="space-y-2">
        {list.data?.conversations.content.map((c) => (
          <Card key={c.id} label={`Chat with ${c.customerName ?? "customer"}`} className="p-0">
            <button className="flex w-full flex-wrap items-center gap-3 p-4 text-left hover:bg-primary-soft/40" onClick={() => go({ id: c.id })}>
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{c.customerName ?? "Customer"}
                  {c.waiting && <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-xs font-semibold text-white">Waiting</span>}</p>
                <p className="truncate text-sm text-ink-muted">
                  {c.lastAuthor === "CUSTOMER" ? "" : c.lastAuthor === "BOT" ? "Assistant: " : "Operator: "}{c.lastText}</p>
              </div>
              <StatusPill status={c.status} />
              <span className="text-xs text-ink-muted">{dateTime(c.lastMessageAt)}</span>
            </button>
          </Card>
        ))}
      </div>
      {list.data && list.data.conversations.totalPages > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-sm">
          <Button variant="secondary" disabled={page === 0} onClick={() => go({ page: String(page - 1) })}>Previous</Button>
          <span>Page {page + 1} / {list.data.conversations.totalPages}</span>
          <Button variant="secondary" disabled={page + 1 >= list.data.conversations.totalPages} onClick={() => go({ page: String(page + 1) })}>Next</Button>
        </div>
      )}
      {selected && <ConversationDrawer id={selected} onClose={() => go({ id: null })} />}
    </div>
  );
}

function StatusPill({ status }: { status: SupportStatus }) {
  const color = { NEEDS_HUMAN: "bg-accent text-white", HUMAN: "bg-primary-soft", BOT: "bg-bg text-ink-muted" }[status];
  return <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${color}`}>{SUPPORT_STATUS[status]}</span>;
}

function ConversationDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useQuery({
    queryKey: ["support", "conversation", id],
    queryFn: () => adminSupportConversation(id),
    refetchInterval: 3_000,
  });
  return (
    <div className="fixed inset-0 z-30 flex justify-end bg-ink/30" onClick={onClose}>
      <aside className="flex h-full w-full max-w-lg flex-col bg-bg shadow-xl" onClick={(e) => e.stopPropagation()}
        role="dialog" aria-modal aria-label="Support conversation">
        <div className="flex items-start justify-between border-b border-line p-5">
          <div>
            <h2 className="text-lg font-bold">{data?.customerName ?? "Conversation"}</h2>
            {data?.customerEmail && <p className="text-sm text-ink-muted">{data.customerEmail}</p>}
          </div>
          <div className="flex items-center gap-2">
            {data && <StatusPill status={data.status} />}
            <button onClick={onClose} className="rounded-lg p-1.5 hover:bg-white" aria-label="Close"><X className="size-5" /></button>
          </div>
        </div>
        {error && <div className="p-5"><ErrorBox>{errorMessage(error)}</ErrorBox></div>}
        {data ? <Conversation conversation={data} /> : !error && <Spinner />}
      </aside>
    </div>
  );
}

function Conversation({ conversation: c }: { conversation: AdminSupportConversation }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const saved = (next: AdminSupportConversation) => {
    queryClient.setQueryData(["support", "conversation", c.id], next);
    queryClient.invalidateQueries({ queryKey: ["support", "inbox"] });
    queryClient.invalidateQueries({ queryKey: ["support", "waiting"] });
  };
  const reply = useMutation({ mutationFn: (t: string) => replySupport(c.id, t), onSuccess: (next) => { saved(next); setText(""); } });
  const handBack = useMutation({ mutationFn: () => handBackSupport(c.id), onSuccess: saved });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) reply.mutate(text.trim());
  };

  return (
    <>
      <div className="flex-1 overflow-y-auto p-4"><MessageList messages={c.messages} mine="ADMIN" /></div>
      <form onSubmit={submit} className="space-y-2 border-t border-line bg-white p-4">
        {(reply.error || handBack.error) && <ErrorBox>{errorMessage(reply.error ?? handBack.error)}</ErrorBox>}
        <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} aria-label="Reply"
          placeholder="Reply as an operator. The assistant stops answering in this chat."
          className="w-full resize-none rounded-xl border border-line px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30" />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={!text.trim()} loading={reply.isPending}>Send reply</Button>
          {c.status !== "BOT" && (
            <Button type="button" variant="secondary" loading={handBack.isPending} onClick={() => handBack.mutate()}>
              <Bot className="size-4" /> Hand back to the bot</Button>
          )}
        </div>
      </form>
    </>
  );
}

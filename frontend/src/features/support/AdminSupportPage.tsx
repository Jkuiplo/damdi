import { useSupportSend } from "./useSupportSend";
import { tr } from "../../i18n";
import { useState, type FormEvent } from "react";
import { useSearchParams } from "react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bot, MessagesSquare } from "lucide-react";
import { adminSupportConversation, handBackSupport, replySupport, supportInbox } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { AdminSupportConversation, SupportStatus } from "../../api/types";
import { Overlay } from "../../components/Overlay";
import { Button, Card, EmptyState, ErrorBox, PageHeader, Pill, Spinner, Textarea } from "../../components/ui";
import { dateTime } from "../../lib/format";
import { MessageList } from "./MessageList";

export const SUPPORT_STATUS: Record<SupportStatus, string> = {
  NEEDS_HUMAN: tr("Needs operator"), HUMAN: tr("With operator"), BOT: tr("Bot"),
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
      <PageHeader title={tr("Support")} subtitle={tr("Customer chats. The assistant answers first and hands over when it can't help.")} />
      <div className="-mx-4 mb-6 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0" role="tablist">
        {TABS.map((t) => (
          <button key={t || "ALL"} role="tab" aria-selected={status === t} onClick={() => go({ status: t || null, page: null, id: null })}
            className="chip font-semibold">
            {t ? SUPPORT_STATUS[t] : tr("All")}
            {t && list.data && <span className="chip-count">{list.data.counts[t]}</span>}
          </button>
        ))}
      </div>
      {list.isLoading && <Spinner />}
      {list.error && <ErrorBox>{errorMessage(list.error)}</ErrorBox>}
      {list.data?.conversations.content.length === 0 && <EmptyState icon={<MessagesSquare />} title={tr("No conversations")}>{tr("Customer chats appear here by themselves.")}</EmptyState>}
      <div className="space-y-3">
        {list.data?.conversations.content.map((c) => (
          <Card key={c.id} label={tr("Chat with {{v0}}", { v0: c.customerName ?? tr("customer") })} className="card-link overflow-hidden p-0">
            <button className="row-hover flex w-full flex-wrap items-center gap-4 p-4 text-left focus-visible:-outline-offset-2 sm:px-6" onClick={() => go({ id: c.id })}>
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-semibold">{c.customerName ?? tr("Customer")}
                  {c.waiting && <Pill tone="ink">{tr("Waiting")}</Pill>}</p>
                <p className="mt-1 truncate text-sm text-muted">
                  {c.lastAuthor === "CUSTOMER" ? "" : c.lastAuthor === "BOT" ? tr("Assistant: ") : tr("Operator: ")}{c.lastText}</p>
              </div>
              <StatusPill status={c.status} />
              <span className="num text-[13px] text-muted">{dateTime(c.lastMessageAt)}</span>
            </button>
          </Card>
        ))}
      </div>
      {list.data && list.data.conversations.totalPages > 1 && (
        <div className="mt-4 flex items-center justify-end gap-2 text-sm">
          <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => go({ page: String(page - 1) })}>{tr("Previous")}</Button>
          <span className="num">{tr("Page")} {page + 1} / {list.data.conversations.totalPages}</span>
          <Button variant="secondary" size="sm" disabled={page + 1 >= list.data.conversations.totalPages} onClick={() => go({ page: String(page + 1) })}>{tr("Next")}</Button>
        </div>
      )}
      {selected && <ConversationDrawer key={selected} id={selected} onClose={() => go({ id: null })} />}
    </div>
  );
}

function StatusPill({ status }: { status: SupportStatus }) {
  const tone = ({ NEEDS_HUMAN: "ink", HUMAN: "tint", BOT: "neutral" } as const)[status];
  return <Pill tone={tone}>{SUPPORT_STATUS[status]}</Pill>;
}

function ConversationDrawer({ id, onClose }: { id: string; onClose: () => void }) {
  const { data, error } = useQuery({
    queryKey: ["support", "conversation", id],
    queryFn: () => adminSupportConversation(id),
    refetchInterval: 3_000,
  });
  return (
    <Overlay title={data?.customerName ?? tr("Conversation")} label={tr("Support conversation")} onClose={onClose}
      subtitle={(data?.customerEmail || data) && (
        <span className="flex flex-wrap items-center gap-2">{data?.customerEmail}{data && <StatusPill status={data.status} />}</span>
      )}
      footer={data && <ReplyForm conversation={data} />}>
      {error && <div className="px-4 sm:px-6"><ErrorBox>{errorMessage(error)}</ErrorBox></div>}
      {data ? <div className="border-t border-line-soft px-4 py-4 sm:px-6"><MessageList messages={data.messages} mine="ADMIN" courier={data.customerRole === "COURIER"} /></div> : !error && <Spinner />}
    </Overlay>
  );
}

function ReplyForm({ conversation: c }: { conversation: AdminSupportConversation }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const saved = (next: AdminSupportConversation) => {
    void queryClient.cancelQueries({ queryKey: ["support", "conversation", c.id] });
    queryClient.setQueryData(["support", "conversation", c.id], next);
    queryClient.invalidateQueries({ queryKey: ["support", "inbox"] });
    queryClient.invalidateQueries({ queryKey: ["support", "waiting"] });
  };
  const reply = useSupportSend((request) => replySupport(c.id, request), (next) => { saved(next); setText(""); });
  const handBack = useMutation({ mutationFn: () => handBackSupport(c.id), onSuccess: saved });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!handBack.isPending) reply.send(text);
  };

  return (
    <>
      <form onSubmit={submit} className="space-y-3">
        {(reply.error || handBack.error) && <ErrorBox>{errorMessage(reply.error ?? handBack.error)}</ErrorBox>}
        <Textarea disabled={reply.isPending} value={text} onChange={(e) => setText(e.target.value)} maxLength={1000} rows={3} aria-label={tr("Reply")}
          placeholder={tr("Reply as an operator. The assistant stops answering in this chat.")}
          className="min-h-24 resize-none" />
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={!text.trim() || handBack.isPending} loading={reply.isPending}>{tr("Send reply")}</Button>
          {c.customerRole !== "COURIER" && c.status !== "BOT" && (
            <Button type="button" variant="secondary" disabled={reply.isPending} loading={handBack.isPending} onClick={() => handBack.mutate()}>
              <Bot className="size-4" aria-hidden /> {tr("Hand back to the bot")}</Button>
          )}
        </div>
      </form>
    </>
  );
}

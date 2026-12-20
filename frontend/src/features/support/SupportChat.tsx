import { tr } from "../../i18n";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Headset, MessageCircle, X } from "lucide-react";
import { sendSupportMessage, supportConversation } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { SupportConversation, SupportMessage } from "../../api/types";
import { Overlay, useOverlayClose } from "../../components/Overlay";
import { Button, Chip, ErrorBox, IconButton, Spinner } from "../../components/ui";
import { hasUnread } from "../../lib/supportUnread";
import { useMediaQuery, WIDE } from "../../lib/useMediaQuery";
import { MessageList } from "./MessageList";

const SEEN_KEY = "damdi.supportSeen";
const MAX = 1000;
/** one tap sends the text as a message */
const QUICK_REPLIES = [tr("Where is my order?"), tr("When will it arrive?"), tr("Payment question")];
/** the assistant hands over when a message asks for an operator */
const ASK_OPERATOR = tr("I'd like to talk to an operator");

/**
 * The customer's support chat: a round button (bottom right, on every customer page) that opens
 * the conversation. Polls every 3 s while open, every 20 s while closed (for the "new reply" dot).
 */
export function SupportChat() {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => localStorage.getItem(SEEN_KEY));
  const closeRef = useRef<((force?: boolean) => void) | null>(null);
  const { data } = useQuery({
    queryKey: ["support", "mine"],
    queryFn: supportConversation,
    refetchInterval: open ? 3_000 : 20_000,
  });
  const messages = data?.messages ?? [];
  const lastId = messages.at(-1)?.id ?? null;

  // while the chat is open, everything in it counts as read
  useEffect(() => {
    if (open && lastId) { localStorage.setItem(SEEN_KEY, lastId); setSeen(lastId); }
  }, [open, lastId]);
  const close = useCallback(() => setOpen(false), []);
  const unread = !open && hasUnread(messages, seen);

  return (
    <>
      <button onClick={() => (open ? closeRef.current?.() : setOpen(true))} aria-expanded={open}
        aria-label={unread ? tr("Support chat, new reply") : tr("Support chat")} title={tr("Support")}
        className={`fixed bottom-5 right-5 z-[60] flex size-15 items-center justify-center rounded-full bg-ink text-on-dark shadow-[var(--shadow-hover)] transition-[transform,background-color] duration-200 hover:bg-action-hover active:scale-[.96] mb-[env(safe-area-inset-bottom)] ${
          open ? "max-md:hidden" : ""}`}>
        <span className="relative size-6">
          <MessageCircle aria-hidden className={`absolute inset-0 size-6 transition-[opacity,transform] duration-250 ${open ? "rotate-90 scale-50 opacity-0" : ""}`} />
          <X aria-hidden className={`absolute inset-0 size-6 transition-[opacity,transform] duration-250 ${open ? "" : "-rotate-90 scale-50 opacity-0"}`} />
        </span>
        {unread && <span className="absolute right-0 top-0 size-4 rounded-full border-2 border-surface bg-spark" />}
      </button>
      {open && <ChatPanel conversation={data} onClose={close} closeRef={closeRef} />}
    </>
  );
}

function ChatPanel({ conversation, onClose, closeRef }: {
  conversation: SupportConversation | undefined; onClose: () => void;
  closeRef: React.MutableRefObject<((force?: boolean) => void) | null>;
}) {
  const queryClient = useQueryClient();
  const wide = useMediaQuery(WIDE);
  const [text, setText] = useState("");
  const send = useMutation({
    mutationFn: sendSupportMessage,
    onSuccess: (saved) => { queryClient.setQueryData(["support", "mine"], saved); setText(""); },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim() && !send.isPending) send.mutate(text.trim());
  };
  const quick = (t: string) => { if (!send.isPending) send.mutate(t); };

  // shown at once while the server works on the answer
  const pending: SupportMessage[] = send.isPending && send.variables
    ? [{ id: "pending", author: "CUSTOMER", authorName: null, text: send.variables, createdAt: new Date().toISOString() }]
    : [];
  const messages = [...(conversation?.messages ?? []), ...pending];
  const status = conversation?.status ?? "BOT";
  const hasText = !!text.trim();

  return (
    <Overlay kind="chat" title={tr("Support")} onClose={onClose} closeRef={closeRef}
      header={<ChatHeader status={status} onOperator={() => quick(ASK_OPERATOR)} busy={send.isPending} />}
      footer={
        <form onSubmit={submit} className="space-y-3">
          {send.error && <ErrorBox>{errorMessage(send.error)}</ErrorBox>}
          {status === "BOT" && !send.isPending && (
            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none] sm:-mx-6 sm:px-6" role="group" aria-label={tr("Quick replies")}>
              {QUICK_REPLIES.map((q) => <Chip key={q} className="text-[13px]" onClick={() => quick(q)}>{q}</Chip>)}
            </div>
          )}
          <div className="flex items-end gap-2">
            <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX} rows={1} aria-label={tr("Your message")}
              placeholder={tr("Write a message…")} disabled={send.isPending} data-autofocus={wide || undefined}
              onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) submit(e); }}
              className="field max-h-32 min-h-12 flex-1 resize-none rounded-[24px] px-4 py-3 [field-sizing:content]" />
            <button type="submit" disabled={!hasText || send.isPending} aria-label={tr("Send")}
              className={`flex size-12 shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-200 active:scale-[.96] disabled:cursor-not-allowed ${
                hasText ? "bg-action text-on-dark hover:bg-action-hover" : "bg-line-soft text-muted"}`}>
              <ArrowUp className="size-5" aria-hidden />
            </button>
          </div>
          <p className="text-xs text-muted">{tr("Don't share card details. Messages may be answered by an AI assistant.")}</p>
        </form>
      }>
      <div className="px-4 py-4 sm:px-6">
        {!conversation ? <Spinner /> : messages.length === 0
          ? <p className="py-8 text-center text-sm text-muted">{tr("Ask about an order, delivery or payment.")}<br />{tr("Example: “Where is my order?”")}</p>
          : <MessageList messages={messages} mine="CUSTOMER" typing={send.isPending && status === "BOT"} />}
      </div>
    </Overlay>
  );
}

function ChatHeader({ status, onOperator, busy }: { status: SupportConversation["status"]; onOperator: () => void; busy: boolean }) {
  const close = useOverlayClose();
  return (
    <div className="flex items-center gap-3 border-b border-line-soft px-4 py-3 sm:px-6">
      <span className="relative shrink-0">
        <span aria-hidden className="flex size-10 items-center justify-center rounded-[12px] bg-ink text-base font-extrabold text-on-dark">
          d
        </span>
        <span className="online-dot absolute -bottom-0.5 -right-0.5 ring-2 ring-surface" aria-hidden />
      </span>
      <div className="min-w-0 flex-1">
        <p className="truncate font-semibold leading-tight">
          {status === "BOT" ? tr("Assistant · replies instantly") : tr("Support")}
        </p>
        <p className="mt-1 line-clamp-2 text-xs leading-snug text-muted">
          {status === "BOT" ? tr("Our assistant answers right away; ask for an operator any time.")
            : status === "NEEDS_HUMAN" ? tr("An operator will reply here soon.") : tr("You're talking to an operator.")}
        </p>
      </div>
      {status === "BOT" && (
        <Button variant="secondary" size="sm" className="px-3" disabled={busy} onClick={onOperator}>
          <Headset className="size-4" aria-hidden /> {tr("Operator")}
        </Button>
      )}
      <IconButton label={tr("Close")} onClick={close} tooltipSide="bottom" className="-mr-2"><X className="size-5" aria-hidden /></IconButton>
    </div>
  );
}

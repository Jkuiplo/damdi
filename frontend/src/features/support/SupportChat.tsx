import { useCallback, useEffect, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { MessageCircle, SendHorizontal } from "lucide-react";
import { sendSupportMessage, supportConversation } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { SupportConversation, SupportMessage } from "../../api/types";
import { BottomSheet } from "../../components/BottomSheet";
import { ErrorBox, Spinner } from "../../components/ui";
import { hasUnread } from "../../lib/supportUnread";
import { MessageList } from "./MessageList";

const SEEN_KEY = "damdi.supportSeen";
const MAX = 1000;

/**
 * The customer's support chat: a round button (bottom right, on every customer page) that opens
 * the conversation. Polls every 3 s while open, every 20 s while closed (for the "new reply" dot).
 */
export function SupportChat() {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(() => localStorage.getItem(SEEN_KEY));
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
      <button onClick={() => setOpen(true)} aria-label={unread ? "Support chat, new reply" : "Support chat"} title="Support"
        className="fixed bottom-5 right-5 z-30 flex size-14 items-center justify-center rounded-full bg-ink text-white shadow-lg hover:bg-ink/90">
        <MessageCircle className="size-6" />
        {unread && <span className="absolute right-1 top-1 size-3.5 rounded-full border-2 border-white bg-accent" />}
      </button>
      {open && (
        <BottomSheet title="Support" onClose={close}>
          <ChatPanel conversation={data} />
        </BottomSheet>
      )}
    </>
  );
}

function ChatPanel({ conversation }: { conversation: SupportConversation | undefined }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState("");
  const send = useMutation({
    mutationFn: sendSupportMessage,
    onSuccess: (saved) => { queryClient.setQueryData(["support", "mine"], saved); setText(""); },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim() && !send.isPending) send.mutate(text.trim());
  };

  // shown at once while the server works on the answer
  const pending: SupportMessage[] = send.isPending && send.variables
    ? [{ id: "pending", author: "CUSTOMER", authorName: null, text: send.variables, createdAt: new Date().toISOString() }]
    : [];
  const messages = [...(conversation?.messages ?? []), ...pending];
  const status = conversation?.status ?? "BOT";

  return (
    <div className="flex h-[80vh] flex-col sm:h-[70vh]">
      <div className="border-b border-line p-5 pr-14">
        <h3 className="text-lg font-bold">Support</h3>
        <p className="text-sm text-ink-muted">
          {status === "BOT" ? "Our assistant answers right away; ask for an operator any time."
            : status === "NEEDS_HUMAN" ? "An operator will reply here soon." : "You're talking to an operator."}
        </p>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        {!conversation ? <Spinner /> : messages.length === 0
          ? <p className="py-8 text-center text-sm text-ink-muted">Ask about an order, delivery or payment.<br />Example: “Where is my order?”</p>
          : <MessageList messages={messages} mine="CUSTOMER" typing={send.isPending && status === "BOT"} />}
      </div>
      <form onSubmit={submit} className="space-y-2 border-t border-line p-4">
        {send.error && <ErrorBox>{errorMessage(send.error)}</ErrorBox>}
        <div className="flex items-end gap-2">
          <textarea value={text} onChange={(e) => setText(e.target.value)} maxLength={MAX} rows={2} aria-label="Your message"
            placeholder="Write a message…" disabled={send.isPending}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) submit(e); }}
            className="min-h-11 flex-1 resize-none rounded-xl border border-line px-3 py-2 text-sm focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30" />
          <button type="submit" disabled={!text.trim() || send.isPending} aria-label="Send"
            className="flex size-11 items-center justify-center rounded-xl bg-primary text-ink disabled:opacity-50">
            <SendHorizontal className="size-5" />
          </button>
        </div>
        <p className="text-xs text-ink-muted">Don't share card details. Messages may be answered by an AI assistant.</p>
      </form>
    </div>
  );
}

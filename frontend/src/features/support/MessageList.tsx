import { tr } from "../../i18n";
import { useEffect, useRef } from "react";
import { Bot, Headset } from "lucide-react";
import type { SupportMessage } from "../../api/types";
import { shortTime } from "../../lib/format";

/**
 * The messages of one conversation, newest at the bottom (scrolls there when one arrives).
 * "mine" is the author shown on the right: the customer in the customer's chat, operators in the admin view.
 * Messages that arrive while it is open slide in; the ones already there when it opened do not.
 */
export function MessageList({ messages, mine, typing = false }: {
  messages: SupportMessage[]; mine: "CUSTOMER" | "ADMIN"; typing?: boolean;
}) {
  const end = useRef<HTMLLIElement>(null);
  const initial = useRef(messages.length);
  useEffect(() => { end.current?.scrollIntoView?.({ block: "end" }); }, [messages.length, typing]);

  return (
    <ol className="space-y-3" aria-label={tr("Messages")} aria-live="polite">
      {messages.map((m, i) => {
        const right = m.author === mine;
        return (
          <li key={m.id} className={`flex ${right ? "justify-end" : "justify-start"} ${i >= initial.current ? "msg-in" : ""}`}>
            <div className={`max-w-[85%] px-4 py-2 text-[15px] leading-snug ${
              right
                ? "rounded-[20px_20px_6px_20px] bg-ink text-on-dark"
                : `rounded-[20px_20px_20px_6px] border border-line ${m.author === "BOT" ? "bg-surface" : "bg-surface-2"}`}`}>
              {!right && m.author !== "CUSTOMER" && (
                <p className="mb-1 flex items-center gap-1 text-xs font-semibold text-muted">
                  {m.author === "BOT" ? <Bot className="size-3.5" aria-hidden /> : <Headset className="size-3.5" aria-hidden />} {m.authorName}
                </p>
              )}
              {!right && m.author === "CUSTOMER" && <p className="mb-1 text-xs font-semibold text-muted">{tr("Customer")}</p>}
              <p className="whitespace-pre-wrap break-words">{m.text}</p>
              <p className={`num mt-1 text-right text-[11px] ${right ? "text-on-dark/70" : "text-muted"}`}>{shortTime(m.createdAt)}</p>
            </div>
          </li>
        );
      })}
      {typing && (
        <li className="msg-in flex justify-start">
          <span className="inline-flex items-center rounded-[20px_20px_20px_6px] border border-line bg-surface px-4 py-3">
            <span className="typing" aria-hidden><span /><span /><span /></span>
            <span className="sr-only">{tr("Assistant is typing…")}</span>
          </span>
        </li>
      )}
      <li ref={end} aria-hidden className="h-0" />
    </ol>
  );
}

import { useEffect, useRef } from "react";
import { Bot, Headset } from "lucide-react";
import type { SupportMessage } from "../../api/types";
import { shortTime } from "../../lib/format";

/**
 * The messages of one conversation, newest at the bottom (scrolls there when one arrives).
 * "mine" is the author shown on the right: the customer in the customer's chat, operators in the admin view.
 */
export function MessageList({ messages, mine, typing = false }: {
  messages: SupportMessage[]; mine: "CUSTOMER" | "ADMIN"; typing?: boolean;
}) {
  const end = useRef<HTMLLIElement>(null);
  useEffect(() => { end.current?.scrollIntoView?.({ block: "end" }); }, [messages.length, typing]);

  return (
    <ol className="space-y-2" aria-label="Messages" aria-live="polite">
      {messages.map((m) => {
        const right = m.author === mine;
        return (
          <li key={m.id} className={`flex ${right ? "justify-end" : "justify-start"}`}>
            <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm ${
              right ? "rounded-br-sm bg-primary text-ink" : m.author === "BOT" ? "rounded-bl-sm bg-bg ring-1 ring-line" : "rounded-bl-sm bg-white ring-1 ring-primary"}`}>
              {!right && m.author !== "CUSTOMER" && (
                <p className="mb-0.5 flex items-center gap-1 text-xs font-semibold text-ink-muted">
                  {m.author === "BOT" ? <Bot className="size-3.5" /> : <Headset className="size-3.5" />} {m.authorName}
                </p>
              )}
              {!right && m.author === "CUSTOMER" && <p className="mb-0.5 text-xs font-semibold text-ink-muted">Customer</p>}
              <p className="whitespace-pre-wrap break-words">{m.text}</p>
              <p className={`mt-0.5 text-right text-[11px] ${right ? "text-ink/60" : "text-ink-muted"}`}>{shortTime(m.createdAt)}</p>
            </div>
          </li>
        );
      })}
      {typing && (
        <li className="flex justify-start">
          <span className="rounded-2xl rounded-bl-sm bg-bg px-3 py-2 text-sm text-ink-muted ring-1 ring-line">Assistant is typing…</span>
        </li>
      )}
      <li ref={end} aria-hidden className="h-0" />
    </ol>
  );
}

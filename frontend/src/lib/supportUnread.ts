import type { SupportMessage } from "../api/types";

/**
 * Has the bot or an operator written since the customer last looked? "Last looked" is the id of
 * the newest message the customer has seen (kept in localStorage). The customer's own messages
 * never count as unread.
 */
export function hasUnread(messages: SupportMessage[], seenId: string | null): boolean {
  const lastReply = [...messages].reverse().find((m) => m.author !== "CUSTOMER");
  if (!lastReply) return false;
  if (!seenId) return true;
  const seenAt = messages.findIndex((m) => m.id === seenId);
  return seenAt === -1 || messages.indexOf(lastReply) > seenAt;
}

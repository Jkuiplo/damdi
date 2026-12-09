/**
 * Which waiting ("New") orders arrived since the last poll. By id, not by count: if one order is
 * accepted while another arrives, the count stays the same but there is a new order.
 * `known` is null on the first poll: orders already waiting when the page opens do not count as
 * arrivals (they are still highlighted and still repeat the chime, see useKitchenAlerts).
 */
export function arrivals(known: ReadonlySet<string> | null, waiting: string[]): { arrived: string[]; known: Set<string> } {
  if (known === null) return { arrived: [], known: new Set(waiting) };
  const arrived = waiting.filter((id) => !known.has(id));
  return { arrived, known: new Set([...known, ...waiting]) };
}

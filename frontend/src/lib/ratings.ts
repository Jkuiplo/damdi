import { decimal, tr } from "../i18n";
import type { DishRatings, MenuItem } from "../api/types";

/** "4.6" for a rated dish, "New" while it has fewer than 3 ratings (the server sends no average then). */
export function ratingText(rating: MenuItem["rating"]): string {
  return rating?.average != null ? decimal(rating.average) : tr("New");
}

/** The newest order the customer has not rated or dismissed yet: the one to ask about. */
export function orderToAsk(toRate: DishRatings[] | undefined, dismissed: string[]): DishRatings | undefined {
  return toRate?.find((o) => o.canRate && !dismissed.includes(o.orderId));
}

// "Not now" is remembered per order in this browser only: harmless to forget, nothing to store on a server.
const KEY = "damdi.rating.dismissed";
export function dismissedOrders(): string[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? "[]");
  } catch {
    return [];
  }
}
export function dismissOrder(orderId: string) {
  localStorage.setItem(KEY, JSON.stringify([...dismissedOrders(), orderId].slice(-50)));
}

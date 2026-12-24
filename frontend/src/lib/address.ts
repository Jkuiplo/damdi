import { tr } from "../i18n";
import type { DeliveryAddress, PaymentMethod, PaymentStatus } from "../api/types";

/**
 * Splits the map's short address ("Kenesary St 40", "Kenesary, 40") into street and building.
 * The building is the last word if it has a digit; otherwise everything is the street.
 */
export function splitStreetLabel(label: string): { street: string; building: string } {
  const m = label.trim().match(/^(.*?)[,\s]+(\S*\d\S*)$/);
  return m ? { street: m[1].trim(), building: m[2] } : { street: label.trim(), building: "" };
}

/**
 * The pin moved away from the previous order's address: empties every field that still holds the
 * previous value, so grandma's apartment does not end up on a new street. Edited fields stay.
 */
export function withoutPrevious<T extends Record<string, string>>(form: T, previous: T): T {
  return Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v === previous[k] ? "" : v])) as T;
}

/** "apt 12 · entrance 2 · floor 4 · intercom 12K": only the parts that were given. */
export function addressDetails(a: DeliveryAddress | null | undefined): string {
  if (!a) return "";
  return [
    a.apartment && tr("apt {{v0}}", { v0: a.apartment }),
    a.entrance && tr("entrance {{v0}}", { v0: a.entrance }),
    a.floor && tr("floor {{v0}}", { v0: a.floor }),
    a.intercom && tr("intercom {{v0}}", { v0: a.intercom }),
  ].filter(Boolean).join(" · ");
}

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: tr("Cash to the courier"),
  CARD: tr("Card (demo)"),
};

/** What the customer, courier and admin read about the money. */
export function paymentText(method: PaymentMethod, status: PaymentStatus): string {
  switch (status) {
    case "PAY_ON_DELIVERY": return tr("Cash on delivery");
    case "PAID": return method === "CARD" ? tr("Paid by card (demo)") : tr("Paid in cash");
    case "REFUNDED": return tr("Refunded to card (demo)");
    case "NOT_PAID": return tr("Not paid (cancelled)");
  }
}

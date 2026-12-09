import type { DeliveryAddress, PaymentMethod, PaymentStatus } from "../api/types";

/**
 * Splits the map's short address ("Kenesary St 40", "Kenesary, 40") into street and building.
 * The building is the last word if it has a digit; otherwise everything is the street.
 */
export function splitStreetLabel(label: string): { street: string; building: string } {
  const m = label.trim().match(/^(.*?)[,\s]+(\S*\d\S*)$/);
  return m ? { street: m[1].trim(), building: m[2] } : { street: label.trim(), building: "" };
}

/** "apt 12 · entrance 2 · floor 4 · intercom 12K": only the parts that were given. */
export function addressDetails(a: DeliveryAddress | null | undefined): string {
  if (!a) return "";
  return [
    a.apartment && `apt ${a.apartment}`,
    a.entrance && `entrance ${a.entrance}`,
    a.floor && `floor ${a.floor}`,
    a.intercom && `intercom ${a.intercom}`,
  ].filter(Boolean).join(" · ");
}

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  CASH: "Cash to the courier",
  CARD: "Card (demo)",
};

/** What the customer, courier and admin read about the money. */
export function paymentText(method: PaymentMethod, status: PaymentStatus): string {
  switch (status) {
    case "PAY_ON_DELIVERY": return "Cash on delivery";
    case "PAID": return method === "CARD" ? "Paid by card (demo)" : "Paid in cash";
    case "REFUNDED": return "Refunded to card (demo)";
    case "NOT_PAID": return "Not paid (cancelled)";
  }
}

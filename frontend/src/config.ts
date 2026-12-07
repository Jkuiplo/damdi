// Build-time constants. The display name lives here and nowhere else.
export const APP_NAME = "Dämdi";

/** How often the live screens refresh (ms). */
export const POLL = {
  tracking: 3_000,      // courier position on the customer's map
  orders: 5_000,        // order lists and statuses
  location: 4_000,      // courier app posts its position
  routeRefresh: 15_000, // recompute route / ETA
};

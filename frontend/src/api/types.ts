// Mirrors of the backend DTOs (services/*/api/dto). Money is in minor units.

export type Role = "CUSTOMER" | "RESTAURANT_STAFF" | "RESTAURANT_OWNER" | "COURIER" | "ADMIN";

export type OrderStatus = "CREATED" | "ACCEPTED" | "PREPARING" | "READY" | "PICKED_UP" | "DELIVERED" | "CANCELLED";

export interface User {
  language?: string | null;
  id: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: Role;
  restaurantId: string | null;
  courierId: string | null;
  enabled: boolean;
  createdAt: string;
  /** After an admin password reset: the app shows only the "set a new password" screen. */
  mustChangePassword: boolean;
  /** Set while the account is locked after too many wrong passwords. */
  lockedUntil: string | null;
}

export interface AuthResponse {
  token: string;
  expiresAt: string;
  user: User;
}

export interface Restaurant {
  id: string;
  name: string;
  description: string | null;
  cuisine: string;
  address: string;
  lat: number;
  lng: number;
  imageUrl: string | null;
  avgPrepMinutes: number;
  /** admin: on the platform at all (inactive = hidden from customers) */
  active: boolean;
  phone: string | null;
  /** empty = no fixed hours (always open) */
  openingHours: OpeningHours[];
  /** the owner's pause button */
  acceptingOrders: boolean;
  /** active AND accepting orders AND within today's hours: decided by restaurant-service */
  openNow: boolean;
  /** next opening (when closed by the hours); null when open, paused or inactive */
  opensAt: string | null;
}

/** One open weekday. day: 1 = Monday ... 7 = Sunday; "HH:mm"; closes <= opens = past midnight. */
export interface OpeningHours {
  day: number;
  opens: string;
  closes: string;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  priceMinor: number;
  imageUrl: string | null;
  available: boolean;
  /** Per portion; null when the restaurant gave none. Single values may be null too. */
  nutrition?: Nutrition | null;
  /** average is null below 3 ratings (the server decides): show "New". */
  rating?: { count: number; average: number | null };
}

export interface Nutrition {
  weightGrams: number | null;
  kcal: number | null;
  proteinG: number | null;
  fatG: number | null;
  carbsG: number | null;
}

/** "How was the food?" for one order; stars null = not rated yet. */
export interface DishRatings {
  orderId: string;
  restaurantName: string;
  deliveredAt: string | null;
  rateUntil: string | null;
  canRate: boolean;
  dishes: { menuItemId: string; name: string; stars: number | null }[];
}

export interface Menu {
  restaurant: Restaurant;
  categories: { id: string; name: string; position: number; items: MenuItem[] }[];
}

export interface StatusChange {
  from: OrderStatus | null;
  to: OrderStatus;
  actorRole: string;
  reason: string | null;
  forced: boolean;
  at: string;
}

export interface Order {
  id: string;
  customerId: string;
  restaurantId: string;
  restaurantName: string;
  restaurantAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  comment: string | null;
  courierId: string | null;
  status: OrderStatus;
  /** null for restaurant staff (no financial data) */
  itemsTotalMinor: number | null;
  deliveryFeeMinor: number | null;
  totalMinor: number | null;
  prepMinutes: number;
  createdAt: string;
  updatedAt: string;
  items: { menuItemId: string; name: string; unitPriceMinor: number | null; quantity: number }[];
  history: StatusChange[];
  /** Structured address; null on old orders and for viewers who may not see it (staff, unassigned couriers). */
  address: DeliveryAddress | null;
  /** null when there is none or the viewer may not see it. */
  contactPhone: string | null;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
}

export type PaymentMethod = "CASH" | "CARD";
/** Derived on the server from the method and the order status. */
export type PaymentStatus = "PAY_ON_DELIVERY" | "PAID" | "REFUNDED" | "NOT_PAID";

export interface DeliveryAddress {
  street: string;
  building: string;
  apartment: string | null;
  entrance: string | null;
  floor: string | null;
  intercom: string | null;
}

/** POST /api/orders/quote: the numbers an order would get now. */
export interface Quote {
  itemsTotalMinor: number;
  deliveryFeeMinor: number;
  totalMinor: number;
  distanceKm: number;
}

export interface Page<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface Location {
  lat: number;
  lng: number;
  heading: number | null;
  updatedAt: string;
}

export interface Courier {
  id: string;
  userId: string;
  name: string;
  phone: string | null;
  vehicle: string;
  active: boolean;
  available: boolean;
  location: Location | null;
}

export interface Tracking {
  orderId: string;
  courierId: string;
  courierName: string;
  vehicle: string;
  courierLocation: Location | null;
  pickup: { lat: number; lng: number };
  dropoff: { lat: number; lng: number };
}

export interface Route {
  distanceMeters: number;
  durationSeconds: number;
  coordinates: [number, number][]; // [lng, lat]
  provider: string;
  approximate: boolean;
}

export interface Photo {
  id: string;
  orderId: string;
  status: "PENDING" | "VERIFIED" | "REJECTED";
  confidence: number | null;
  reason: string | null;
  createdAt: string;
  verifiedAt: string | null;
  downloadUrl: string | null;
}

/** A presigned link for one restaurant/dish picture; confirm with the key afterwards. */
export interface PictureUpload {
  uploadUrl: string;
  method: string;
  headers: Record<string, string>;
  key: string;
  expiresAt: string;
  maxBytes: number;
}

export interface UploadUrl {
  photoId: string;
  method: string;
  url: string;
  headers: Record<string, string>;
  expiresAt: string;
}

export interface Analytics {
  from: string;
  to: string;
  ordersTotal: number;
  ordersDelivered: number;
  ordersCancelled: number;
  revenueMinor: number;
  averageOrderValueMinor: number;
  deliveryFeesMinor: number;
  daily: { day: string; orders: number; delivered: number; revenueMinor: number }[];
  topItems: { menuItemId: string; name: string; quantity: number; revenueMinor: number }[];
  restaurants: { restaurantId: string; name: string; orders: number; revenueMinor: number }[];
}

export interface Address {
  label: string | null; // short street address, null when the provider knows nothing
  full: string | null;
  provider: string;
}

export type AuditAction =
  | "USER_CREATED" | "USER_UPDATED" | "USER_BLOCKED" | "USER_UNBLOCKED" | "PASSWORD_RESET"
  | "PROFILE_UPDATED" | "PASSWORD_CHANGED" | "ACCOUNT_LOCKED" | "ORDER_CANCELLED" | "ORDER_FORCE_STATUS"
  | "ORDER_COURIER_REASSIGNED" | "PARTNER_REQUEST_STATUS_CHANGED";

/** restaurant-service's audit log (restaurants and menus) */
export type RestaurantAuditAction =
  | "TRANSLATION_UPDATED"
  | "RESTAURANT_CREATED" | "RESTAURANT_UPDATED" | "RESTAURANT_ACTIVATED" | "RESTAURANT_DEACTIVATED"
  | "RESTAURANT_PAUSED" | "RESTAURANT_RESUMED" | "OPENING_HOURS_CHANGED"
  | "CATEGORY_CREATED" | "CATEGORY_UPDATED" | "CATEGORY_DELETED"
  | "ITEM_CREATED" | "ITEM_UPDATED" | "ITEM_DELETED" | "ITEM_SOLD_OUT" | "ITEM_BACK_IN_STOCK"
  | "IMAGE_CHANGED" | "IMAGE_REMOVED";

export interface RestaurantAuditEntry {
  id: string;
  at: string;
  actorId: string | null;          // a user of order-service: the page looks the name up
  actorRole: string;
  action: RestaurantAuditAction;
  targetType: "RESTAURANT" | "CATEGORY" | "MENU_ITEM";
  targetId: string;
  targetName: string | null;
  restaurantId: string;
  restaurantName: string | null;
  details: Record<string, unknown>;
}

export interface AuditEntry {
  id: string;
  at: string;
  actorId: string | null;
  actorName: string | null;
  actorRole: string;               // a role, or SYSTEM
  action: AuditAction;
  targetType: "USER" | "ORDER" | "PARTNER_REQUEST";
  targetId: string;
  targetName: string | null;       // users only
  details: Record<string, unknown>;
}

/** "Do you take this order?" (courier-service). secondsLeft comes from the server clock. */
export interface Offer {
  offerId: string;
  orderId: string;
  restaurantName: string;
  restaurantAddress: string;
  pickupLat: number;
  pickupLng: number;
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  distanceKm: number;
  cashToCollectMinor: number;
  expiresAt: string;
  secondsLeft: number;
}

/** An order nobody accepted: every nearby courier declined or let the offer run out. */
export interface DispatchAlert {
  orderId: string;
  restaurantName: string;
  dropoffAddress: string;
  since: string;
  offersMade: number;
}

export interface DispatchDetails {
  orderId: string;
  status: "WAITING" | "OFFERING" | "ASSIGNED" | "NOBODY_ACCEPTED" | "CLOSED" | null;
  offers: { courierId: string; courierName: string | null; status: string; distanceKm: number; offeredAt: string; answeredAt: string | null }[];
  couriers: { courierId: string; courierName: string | null; assignedAt: string; releasedAt: string | null; releaseReason: string | null; finishedAt: string | null }[];
}

/** GET /api/orders/restaurant/{id}/today: the kitchen's day. No money (staff see it). */
export interface KitchenToday {
  date: string;
  timezone: string;
  ordersToday: number;
  inQueue: Record<"CREATED" | "ACCEPTED" | "PREPARING" | "READY", number>;
  readyToday: number;
  cancelledToday: number;
  /** Accept -> Ready, minutes; null when nothing was ready yet */
  avgPrepMinutes: number | null;
  avgPrepMinutes7Days: number | null;
  onTimePercent: number | null;
  lateNow: number;
  /** orders placed per hour today, 24 numbers */
  byHour: number[];
}

export type PartnerRequestStatus = "NEW" | "CONTACTED" | "CREATED" | "REJECTED";

/** "Add your restaurant" request from the landing page (admin view). */
export interface PartnerRequest {
  id: string;
  name: string;
  restaurantName: string;
  contact: string;
  contactKind: "PHONE" | "EMAIL";
  message: string | null;
  status: PartnerRequestStatus;
  note: string | null;
  restaurantId: string | null;
  handledByName: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PartnerRequestPage {
  requests: Page<PartnerRequest>;
  counts: Record<PartnerRequestStatus, number>;
}

// ---- support chat (order-service) ----
export type SupportStatus = "BOT" | "HUMAN" | "NEEDS_HUMAN";
export type SupportAuthor = "CUSTOMER" | "BOT" | "ADMIN";
export interface SupportMessage {
  id: string;
  author: SupportAuthor;
  authorName: string | null;
  text: string;
  createdAt: string;
}
export interface SupportConversation {
  id: string | null;
  status: SupportStatus;
  messages: SupportMessage[];
}
export interface SupportInboxItem {
  id: string;
  customerId: string;
  customerName: string | null;
  status: SupportStatus;
  waiting: boolean;
  lastAuthor: SupportAuthor | null;
  lastText: string | null;
  lastMessageAt: string;
}
export interface SupportInbox {
  conversations: Page<SupportInboxItem>;
  counts: Record<SupportStatus, number>;
  waiting: number;
}
export interface AdminSupportConversation {
  id: string;
  customerId: string;
  customerName: string | null;
  customerEmail: string | null;
  customerRole?: string | null;
  status: SupportStatus;
  waiting: boolean;
  messages: SupportMessage[];
}

import { tr, language } from "../i18n";
// One function per backend endpoint. The comment says which service answers.
import { api } from "./client";
import type {
  Address, Analytics, AuditEntry, AuthResponse, Courier, DeliveryAddress, DispatchAlert, DispatchDetails, DishRatings, KitchenToday, Menu, MenuItem, OpeningHours, Order, OrderStatus, Page, PartnerRequest, PartnerRequestPage, PartnerRequestStatus, PaymentMethod, Photo, Quote,
  Nutrition, Offer, PictureUpload, Restaurant, RestaurantAuditEntry, Route, Role, Tracking, UploadUrl, User,
  AdminSupportConversation, SupportConversation, SupportInbox, SupportStatus,
} from "./types";

// ---- auth (order-service) ----
export const listStaff = () => api<User[]>("/api/auth/staff");
export const createStaff = (body: { fullName: string; email: string; phone?: string }) =>
  api<{ temporaryPassword: string }>("/api/auth/staff", { method: "POST", json: body });
export const login = (email: string, password: string) =>
  api<AuthResponse>("/api/auth/login", { method: "POST", json: { email, password } });
export const register = (body: { email: string; password: string; fullName: string; phone?: string }) =>
  api<AuthResponse>("/api/auth/register", { method: "POST", json: body });

// ---- restaurants (restaurant-service) ----
export const listRestaurants = (q = "", includeInactive = false) =>
  api<Restaurant[]>(`/api/restaurants?lang=${includeInactive ? "source" : language()}&q=${encodeURIComponent(q)}&includeInactive=${includeInactive}`);
export const getMenu = (id: string, source = false) => api<Menu>(`/api/restaurants/${id}/menu?lang=${source ? "source" : language()}`);
export type RestaurantDetails = {
  name: string; cuisine: string; address: string; lat: number; lng: number;
  description?: string; phone?: string; avgPrepMinutes?: number;
};
export const createRestaurant = (body: RestaurantDetails) =>
  api<Restaurant>("/api/restaurants", { method: "POST", json: body });
export const setRestaurantActive = (id: string, active: boolean) =>
  api<Restaurant>(`/api/restaurants/${id}/active`, { method: "PATCH", json: { active } });

/** Details. Optional fields: undefined = unchanged, "" = cleared. */
export const updateRestaurant = (id: string, body: RestaurantDetails) =>
  api<Restaurant>(`/api/restaurants/${id}`, { method: "PUT", json: body });
export const setAcceptingOrders = (id: string, acceptingOrders: boolean) =>
  api<Restaurant>(`/api/restaurants/${id}/accepting-orders`, { method: "PATCH", json: { acceptingOrders } });
export const setOpeningHours = (id: string, days: OpeningHours[]) =>
  api<Restaurant>(`/api/restaurants/${id}/opening-hours`, { method: "PUT", json: { days } });

export type CategoryBody = { name: string; position: number };
export const createCategory = (rid: string, body: CategoryBody) =>
  api<unknown>(`/api/restaurants/${rid}/categories`, { method: "POST", json: body });
export const updateCategory = (rid: string, id: string, body: CategoryBody) =>
  api<unknown>(`/api/restaurants/${rid}/categories/${id}`, { method: "PUT", json: body });
export const deleteCategory = (rid: string, id: string) =>
  api<unknown>(`/api/restaurants/${rid}/categories/${id}`, { method: "DELETE" });

/** imageUrl is left out on purpose: missing = unchanged. Pictures are uploaded with uploadPicture. */
export type ItemBody = { categoryId: string; name: string; description: string | null; priceMinor: number;
  available?: boolean; nutrition?: Nutrition };
export const createItem = (rid: string, body: ItemBody) =>
  api<MenuItem>(`/api/restaurants/${rid}/items`, { method: "POST", json: body });
export const updateItem = (rid: string, id: string, body: ItemBody) =>
  api<MenuItem>(`/api/restaurants/${rid}/items/${id}`, { method: "PUT", json: body });
export const deleteItem = (rid: string, id: string) =>
  api<unknown>(`/api/restaurants/${rid}/items/${id}`, { method: "DELETE" });
export const setItemAvailable = (rid: string, id: string, available: boolean) =>
  api<MenuItem>(`/api/restaurants/${rid}/items/${id}/availability`, { method: "PATCH", json: { available } });

// ---- pictures (restaurant-service) ----
export type PictureTarget = "RESTAURANT" | "MENU_ITEM";
export const pictureUploadUrl = (rid: string, body: { target: PictureTarget; targetId: string; contentType: string; sizeBytes: number }) =>
  api<PictureUpload>(`/api/restaurants/${rid}/images/upload-url`, { method: "POST", json: body });
const picturePath = (rid: string, target: PictureTarget, targetId: string) =>
  target === "RESTAURANT" ? `/api/restaurants/${rid}/image` : `/api/restaurants/${rid}/items/${targetId}/image`;
/** Three steps: an upload link, the file straight to storage, then the server checks and keeps it. */
export async function uploadPicture(rid: string, target: PictureTarget, targetId: string, file: Blob) {
  const link = await pictureUploadUrl(rid, { target, targetId, contentType: file.type, sizeBytes: file.size });
  await uploadToStorage({ url: link.uploadUrl, method: link.method, headers: link.headers }, file);
  return api<unknown>(picturePath(rid, target, targetId), { method: "PUT", json: { key: link.key } });
}
export const removePicture = (rid: string, target: PictureTarget, targetId: string) =>
  api<unknown>(picturePath(rid, target, targetId), { method: "DELETE" });

// ---- dish ratings (order-service) ----
export const orderRatings = (orderId: string) => api<DishRatings>(`/api/orders/${orderId}/ratings`);
export const rateDishes = (orderId: string, ratings: { menuItemId: string; stars: number }[]) =>
  api<DishRatings>(`/api/orders/${orderId}/ratings`, { method: "POST", json: { ratings } });
export const ordersToRate = () => api<DishRatings[]>("/api/orders/my/to-rate");

// ---- orders (order-service) ----
type QuoteBody = {
  restaurantId: string;
  items: { menuItemId: string; quantity: number }[];
  dropoffLat: number;
  dropoffLng: number;
};
export const quoteOrder = (body: QuoteBody) => api<Quote>("/api/orders/quote", { method: "POST", json: body });
export const createOrder = (body: QuoteBody & {
  /** Optional when `address` is given: the server builds it from the address. */
  dropoffAddress?: string;
  comment?: string;
  address?: Omit<DeliveryAddress, "apartment" | "entrance" | "floor" | "intercom"> & Partial<DeliveryAddress>;
  contactPhone?: string;
  paymentMethod?: PaymentMethod;
  /** The total the customer confirmed; a different server total answers 409. */
  expectedTotalMinor?: number;
}, checkoutId: string) => api<Order>("/api/orders", { method: "POST", headers: { "Idempotency-Key": checkoutId }, json: body });
export const myOrders = () => api<Order[]>("/api/orders/my");
export const getOrder = (id: string) => api<Order>(`/api/orders/${id}`);
export const transition = (id: string, to: OrderStatus, reason?: string) =>
  api<Order>(`/api/orders/${id}/transitions`, { method: "POST", json: { to, reason } });
export const restaurantOrders = (restaurantId: string, active: boolean) =>
  api<Order[]>(`/api/orders/restaurant/${restaurantId}?active=${active}`);
export const kitchenToday = (restaurantId: string) => api<KitchenToday>(`/api/orders/restaurant/${restaurantId}/today`);
export const availableOrders = () => api<Order[]>("/api/orders/available");
export const courierOrders = (active: boolean) => api<Order[]>(`/api/orders/courier?active=${active}`);

// ---- analytics + admin (order-service) ----
export const restaurantAnalytics = (id: string, from: string, to: string) =>
  api<Analytics>(`/api/analytics/restaurants/${id}?from=${from}&to=${to}`);
export const platformAnalytics = (from: string, to: string) =>
  api<Analytics>(`/api/analytics/platform?from=${from}&to=${to}`);
export const courierAnalytics = (days: number) => api<{
  from: string; to: string; delivered: number; earningsMinor: number; averageMinor: number;
  daily: { day: string; delivered: number; earningsMinor: number }[];
}>(`/api/analytics/courier?days=${days}`);
export const adminOrders = (params: { status?: string; restaurantId?: string; page: number; size: number }) => {
  const q = new URLSearchParams({ page: String(params.page), size: String(params.size) });
  if (params.status) q.set("status", params.status);
  if (params.restaurantId) q.set("restaurantId", params.restaurantId);
  return api<Page<Order>>(`/api/admin/orders?${q}`);
};
export const activeCounts = () => api<Record<string, number>>("/api/admin/orders/active-counts");
export const forceStatus = (id: string, status: OrderStatus, reason: string) =>
  api<Order>(`/api/admin/orders/${id}/force-status`, { method: "POST", json: { status, reason } });
export const listUsers = (role?: string) => api<User[]>(`/api/admin/users${role ? `?role=${role}` : ""}`);
export const createUser = (body: {
  email: string; password: string; fullName: string; phone?: string; role: Role; restaurantId?: string; vehicle?: string;
}) => api<User>("/api/admin/users", { method: "POST", json: body });
export const updateUser = (id: string, body: { enabled?: boolean; fullName?: string; phone?: string; restaurantId?: string }) =>
  api<User>(`/api/admin/users/${id}`, { method: "PATCH", json: body });
export const resetUserPassword = (id: string) =>
  api<{ temporaryPassword: string }>(`/api/admin/users/${id}/reset-password`, { method: "POST" });
type AuditQuery = { action?: string; targetType?: string; targetId?: string; actorId?: string; restaurantId?: string;
                   from?: string; to?: string; page?: number };
const auditParams = (q: AuditQuery) => {
  const params = new URLSearchParams();
  Object.entries(q).forEach(([k, v]) => { if (v !== undefined && v !== "") params.set(k, String(v)); });
  return params;
};
export const listAudit = (q: AuditQuery) => api<Page<AuditEntry>>(`/api/admin/audit?${auditParams(q)}`);
/** restaurant-service: restaurants and menus (the gateway routes this one admin path there) */
export const listRestaurantAudit = (q: AuditQuery) =>
  api<Page<RestaurantAuditEntry>>(`/api/admin/restaurant-audit?${auditParams(q)}`);

// ---- own account (order-service) ----
export const updateMe = (body: { language?: string; fullName?: string; phone?: string }) =>
  api<User>("/api/auth/me", { method: "PATCH", json: body });
/** Returns a new token: the other sessions of this user end. */
export const changePassword = (body: { currentPassword?: string; newPassword: string }) =>
  api<AuthResponse>("/api/auth/password", { method: "POST", json: body });

// ---- couriers, deliveries, routes (courier-service) ----
export const courierMe = () => api<Courier>("/api/couriers/me");
export const setAvailability = (available: boolean) =>
  api<Courier>("/api/couriers/me/availability", { method: "PATCH", json: { available } });
export const sendLocation = (lat: number, lng: number, heading?: number | null) =>
  api<void>("/api/couriers/me/location", { method: "PUT", json: { lat, lng, heading: heading ?? null } });
export const listCouriers = () => api<Courier[]>("/api/couriers");
export const setCourierActive = (id: string, active: boolean) =>
  api<Courier>(`/api/couriers/${id}/active`, { method: "PATCH", json: { active } });
export const claimOrder = (orderId: string) => api<unknown>(`/api/deliveries/${orderId}/claim`, { method: "POST" });
export const giveBackOrder = (orderId: string, reason: string) =>
  api<void>(`/api/deliveries/${orderId}/give-back`, { method: "POST", json: { reason: reason || null } });
export const myOffers = () => api<Offer[]>("/api/deliveries/offers");
export const acceptOffer = (offerId: string) => api<unknown>(`/api/deliveries/offers/${offerId}/accept`, { method: "POST" });
export const declineOffer = (offerId: string) => api<void>(`/api/deliveries/offers/${offerId}/decline`, { method: "POST" });
export const dispatchAlerts = () => api<DispatchAlert[]>("/api/admin/deliveries/alerts");
export const dispatchDetails = (orderId: string) => api<DispatchDetails>(`/api/admin/deliveries/${orderId}`);
export const reassignCourier = (orderId: string, courierId: string, reason: string) =>
  api<unknown>(`/api/admin/deliveries/${orderId}/assign`, { method: "POST", json: { courierId, reason: reason || null } });
export const tracking = (orderId: string) => api<Tracking>(`/api/deliveries/${orderId}/tracking`);
export const photos = (orderId: string) => api<Photo[]>(`/api/deliveries/${orderId}/photos`);
export const uploadUrl = (orderId: string, contentType: string) =>
  api<UploadUrl>(`/api/deliveries/${orderId}/photos/upload-url`, { method: "POST", json: { contentType } });
export const reverseGeocode = (p: { lat: number; lng: number }) =>
  api<Address>(`/api/geocode/reverse?lat=${p.lat}&lng=${p.lng}`);
export const route = (from: { lat: number; lng: number }, to: { lat: number; lng: number }) =>
  api<Route>(`/api/routes?fromLat=${from.lat}&fromLng=${from.lng}&toLat=${to.lat}&toLng=${to.lng}`);

/** Uploads a file straight to object storage with a presigned URL (no service in between). */
export async function uploadToStorage(target: Pick<UploadUrl, "url" | "method" | "headers">, file: Blob): Promise<void> {
  const res = await fetch(target.url, { method: target.method, headers: target.headers, body: file, signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(tr("Upload failed ({{v0}})", { v0: res.status }));
}

// ---- partner requests (order-service) ----
/** Public, no login. `website` is the honeypot: always "" from a real person. */
export const submitPartnerRequest = (body: { name: string; restaurantName: string; contact: string; message: string; website: string }) =>
  api<{ received: boolean }>("/api/partner-requests", { method: "POST", json: body, anonymous: true });
export const partnerRequests = (status: PartnerRequestStatus | "", page = 0) =>
  api<PartnerRequestPage>(`/api/admin/partner-requests?page=${page}&size=20${status ? `&status=${status}` : ""}`);
export const partnerRequest = (id: string) => api<PartnerRequest>(`/api/admin/partner-requests/${id}`);
export const updatePartnerRequest = (id: string, body: { status?: PartnerRequestStatus; note?: string; restaurantId?: string }) =>
  api<PartnerRequest>(`/api/admin/partner-requests/${id}`, { method: "PATCH", json: body });

// ---- support chat (order-service) ----
export const supportConversation = () => api<SupportConversation>("/api/support/conversation");
/** Waits for the bot's answer (up to ~20 s). */
export const sendSupportMessage = (json: { text: string; requestId: string }) =>
  api<SupportConversation>("/api/support/messages", { method: "POST", json });
export const supportInbox = (status: SupportStatus | "", page = 0) =>
  api<SupportInbox>(`/api/admin/support?page=${page}&size=20${status ? `&status=${status}` : ""}`);
export const supportWaiting = () => api<{ waiting: number }>("/api/admin/support/waiting");
export const adminSupportConversation = (id: string) => api<AdminSupportConversation>(`/api/admin/support/${id}`);
export const replySupport = (id: string, json: { text: string; requestId: string }) =>
  api<AdminSupportConversation>(`/api/admin/support/${id}/messages`, { method: "POST", json });
export const handBackSupport = (id: string) =>
  api<AdminSupportConversation>(`/api/admin/support/${id}/hand-back`, { method: "POST" });

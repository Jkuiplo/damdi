// One function per backend endpoint. The comment says which service answers.
import { api } from "./client";
import type {
  Address, Analytics, AuditEntry, AuthResponse, Courier, Menu, Order, OrderStatus, Page, Photo, Restaurant, Route, Role, Tracking,
  UploadUrl, User,
} from "./types";

// ---- auth (order-service) ----
export const login = (email: string, password: string) =>
  api<AuthResponse>("/api/auth/login", { method: "POST", json: { email, password } });
export const register = (body: { email: string; password: string; fullName: string; phone?: string }) =>
  api<AuthResponse>("/api/auth/register", { method: "POST", json: body });

// ---- restaurants (restaurant-service) ----
export const listRestaurants = (q = "", includeInactive = false) =>
  api<Restaurant[]>(`/api/restaurants?q=${encodeURIComponent(q)}&includeInactive=${includeInactive}`);
export const getMenu = (id: string) => api<Menu>(`/api/restaurants/${id}/menu`);
export const createRestaurant = (body: Partial<Restaurant>) =>
  api<Restaurant>("/api/restaurants", { method: "POST", json: body });
export const setRestaurantActive = (id: string, active: boolean) =>
  api<Restaurant>(`/api/restaurants/${id}/active`, { method: "PATCH", json: { active } });

// ---- orders (order-service) ----
export const createOrder = (body: {
  restaurantId: string;
  items: { menuItemId: string; quantity: number }[];
  dropoffAddress: string;
  dropoffLat: number;
  dropoffLng: number;
  comment?: string;
}) => api<Order>("/api/orders", { method: "POST", json: body });
export const myOrders = () => api<Order[]>("/api/orders/my");
export const getOrder = (id: string) => api<Order>(`/api/orders/${id}`);
export const transition = (id: string, to: OrderStatus, reason?: string) =>
  api<Order>(`/api/orders/${id}/transitions`, { method: "POST", json: { to, reason } });
export const restaurantOrders = (restaurantId: string, active: boolean) =>
  api<Order[]>(`/api/orders/restaurant/${restaurantId}?active=${active}`);
export const availableOrders = () => api<Order[]>("/api/orders/available");
export const courierOrders = (active: boolean) => api<Order[]>(`/api/orders/courier?active=${active}`);

// ---- analytics + admin (order-service) ----
export const restaurantAnalytics = (id: string, from: string, to: string) =>
  api<Analytics>(`/api/analytics/restaurants/${id}?from=${from}&to=${to}`);
export const platformAnalytics = (from: string, to: string) =>
  api<Analytics>(`/api/analytics/platform?from=${from}&to=${to}`);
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
export const listAudit = (q: { action?: string; targetType?: string; targetId?: string; actorId?: string;
                               from?: string; to?: string; page?: number }) => {
  const params = new URLSearchParams();
  Object.entries(q).forEach(([k, v]) => { if (v !== undefined && v !== "") params.set(k, String(v)); });
  return api<Page<AuditEntry>>(`/api/admin/audit?${params}`);
};

// ---- own account (order-service) ----
export const updateMe = (body: { fullName?: string; phone?: string }) =>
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
export const tracking = (orderId: string) => api<Tracking>(`/api/deliveries/${orderId}/tracking`);
export const photos = (orderId: string) => api<Photo[]>(`/api/deliveries/${orderId}/photos`);
export const uploadUrl = (orderId: string, contentType: string) =>
  api<UploadUrl>(`/api/deliveries/${orderId}/photos/upload-url`, { method: "POST", json: { contentType } });
export const reverseGeocode = (p: { lat: number; lng: number }) =>
  api<Address>(`/api/geocode/reverse?lat=${p.lat}&lng=${p.lng}`);
export const route = (from: { lat: number; lng: number }, to: { lat: number; lng: number }) =>
  api<Route>(`/api/routes?fromLat=${from.lat}&fromLng=${from.lng}&toLat=${to.lat}&toLng=${to.lng}`);

/** Uploads a file straight to object storage with a presigned URL (no service in between). */
export async function uploadToStorage(target: UploadUrl, file: Blob): Promise<void> {
  const res = await fetch(target.url, { method: target.method, headers: target.headers, body: file });
  if (!res.ok) throw new Error(`Upload failed (${res.status})`);
}

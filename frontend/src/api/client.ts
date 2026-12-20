import { tr } from "../i18n";
// Thin fetch wrapper: adds the JWT, parses JSON, turns problem+json errors into ApiError.
// All calls go to relative /api/... paths, i.e. through the single gateway.

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly fieldErrors: { field: string; message: string }[] = [],
  ) {
    super(message);
  }
}

let token: string | null = null;
let onUnauthorized: () => void = () => {};

export function setToken(t: string | null) {
  token = t;
}

export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

/** anonymous: never send the token (public forms: an expired token must not turn into a 401). */
export async function api<T>(path: string, init: RequestInit & { json?: unknown; anonymous?: boolean } = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  const sendToken = token && !init.anonymous;
  if (sendToken) headers.set("Authorization", `Bearer ${token}`);
  let body = init.body;
  if (init.json !== undefined) {
    headers.set("Content-Type", "application/json");
    body = JSON.stringify(init.json);
  }
  const { anonymous: _anonymous, json: _json, ...fetchInit } = init;
  const res = await fetch(path, { ...fetchInit, headers, body, signal: fetchInit.signal ?? AbortSignal.timeout(45_000) });
  if (res.status === 401 && sendToken) {
    onUnauthorized(); // expired or invalid token: back to login
  }
  if (!res.ok) {
    let detail = res.statusText || tr("Request failed");
    let fieldErrors: { field: string; message: string }[] = [];
    try {
      const problem = await res.json();
      detail = problem.detail ?? detail;
      fieldErrors = problem.errors ?? [];
    } catch {
      // not JSON
    }
    throw new ApiError(res.status, detail, fieldErrors);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** Human-readable message for any error thrown by api(). */
export function errorMessage(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.fieldErrors.length) {
      return err.fieldErrors.map((e) => `${e.field} ${e.message}`).join(", ");
    }
    return ["Invalid email or password", "This email is already registered", "Access denied"].includes(err.message) ? tr(err.message) : err.message;
  }
  if (err instanceof DOMException && err.name === "TimeoutError") return tr("Request timed out. Check your connection and try again.");
  return tr("Something went wrong. Please try again.");
}

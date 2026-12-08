import { Navigate, Outlet, useLocation } from "react-router";
import type { Role } from "../api/types";
import { ForbiddenPage } from "../features/public/StatusPages";
import { useAuth } from "./AuthContext";

/**
 * Route guards. They are only for navigation comfort: every API call is
 * authorized again by the backend, which is what actually protects data.
 */

/**
 * Not signed in: after "Log out" -> the start page; otherwise (link opened while logged
 * out, session expired) -> login, then back to the page they wanted.
 */
export function RequireAuth() {
  const { user, signedOutReason } = useAuth();
  const location = useLocation();
  if (!user && signedOutReason === "manual") return <Navigate to="/" replace />;
  if (!user) {
    return <Navigate to="/login" replace
      state={{ from: location.pathname + location.search, expired: signedOutReason === "expired" }} />;
  }
  // Logged in with a temporary password from the admin: nothing else until a new one is set.
  // (The backend enforces the same: such a token is refused everywhere else.)
  if (user.mustChangePassword && location.pathname !== SET_PASSWORD_PATH) {
    return <Navigate to={SET_PASSWORD_PATH} replace />;
  }
  return <Outlet />;
}

export const SET_PASSWORD_PATH = "/set-password";

/** Signed in with another role -> explain, don't silently redirect. */
export function RequireRole({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  if (!user || !roles.includes(user.role)) return <ForbiddenPage roles={roles} />;
  return <Outlet />;
}

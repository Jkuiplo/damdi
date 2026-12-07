import { Navigate, Outlet, useLocation } from "react-router";
import type { Role } from "../api/types";
import { homeFor, useAuth } from "./AuthContext";

/**
 * Route guard. This is only for navigation comfort: every API call is
 * authorized again by the backend, which is what actually protects data.
 */
export function RequireRole({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  const location = useLocation();
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!roles.includes(user.role)) return <Navigate to={homeFor(user.role)} replace />;
  return <Outlet />;
}

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setToken, setUnauthorizedHandler } from "../api/client";
import type { AuthResponse, Role, User } from "../api/types";

// Phase 1 keeps the JWT in localStorage for simplicity (survives reloads, works
// with the stateless backend). Trade-off: readable by any script on the page, so
// XSS matters; an httpOnly cookie is the upgrade path (docs/architecture.md).
const STORAGE_KEY = "damdi.auth";

interface AuthState {
  user: User | null;
  token: string | null;
  signIn: (auth: AuthResponse) => void;
  signOut: () => void;
  hasRole: (...roles: Role[]) => boolean;
}

const AuthContext = createContext<AuthState | null>(null);

function loadStored(): AuthResponse | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const auth = JSON.parse(raw) as AuthResponse;
    return new Date(auth.expiresAt) > new Date() ? auth : null;
  } catch {
    return null;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [auth, setAuth] = useState<AuthResponse | null>(() => {
    const stored = loadStored();
    setToken(stored?.token ?? null); // before the first render, so first queries are authenticated
    return stored;
  });

  const signIn = useCallback((a: AuthResponse) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(a));
    setToken(a.token);
    setAuth(a);
  }, []);

  const signOut = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY);
    setToken(null);
    setAuth(null);
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(signOut);
    if (!auth) return;
    // log out exactly when the token expires
    const ms = new Date(auth.expiresAt).getTime() - Date.now();
    const timer = setTimeout(signOut, Math.max(ms, 0));
    return () => clearTimeout(timer);
  }, [auth, signOut]);

  const value = useMemo<AuthState>(
    () => ({
      user: auth?.user ?? null,
      token: auth?.token ?? null,
      signIn,
      signOut,
      hasRole: (...roles) => !!auth && roles.includes(auth.user.role),
    }),
    [auth, signIn, signOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth outside AuthProvider");
  return ctx;
}

/** Where each role lands after login. */
export function homeFor(role: Role): string {
  switch (role) {
    case "CUSTOMER": return "/restaurants";
    case "COURIER": return "/courier";
    case "RESTAURANT_STAFF": return "/kitchen";
    case "RESTAURANT_OWNER": return "/owner";
    case "ADMIN": return "/admin";
  }
}

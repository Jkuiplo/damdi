import { changeLanguage } from "../i18n";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { setToken, setUnauthorizedHandler } from "../api/client";
import type { AuthResponse, Role, User } from "../api/types";

// Phase 1 keeps the JWT in localStorage for simplicity (survives reloads, works
// with the stateless backend). Trade-off: readable by any script on the page, so
// XSS matters; an httpOnly cookie is the upgrade path (docs/architecture.md).
const STORAGE_KEY = "damdi.auth";

/** Why nobody is signed in: decides where the guards send the user (start page or login). */
export type SignedOutReason = "manual" | "expired" | null;

interface AuthState {
  user: User | null;
  token: string | null;
  signedOutReason: SignedOutReason;
  signIn: (auth: AuthResponse) => void;
  signOut: (reason?: "manual" | "expired") => void;
  /** The profile changed (same token): keep the stored copy in step. */
  updateUser: (user: User) => void;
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

  const [signedOutReason, setSignedOutReason] = useState<SignedOutReason>(null);

  const signIn = useCallback((a: AuthResponse) => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(a));
    setToken(a.token);
    setSignedOutReason(null);
    setAuth(a);
    if (a.user.language) setTimeout(() => changeLanguage(a.user.language!), 0);
  }, []);

  const signOut = useCallback((reason: "manual" | "expired" = "manual") => {
    localStorage.removeItem(STORAGE_KEY);
    setToken(null);
    setSignedOutReason(reason);
    setAuth(null);
  }, []);

  const updateUser = useCallback((user: User) => {
    setAuth((a) => {
      if (!a) return a;
      const next = { ...a, user };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      return next;
    });
  }, []);

  useEffect(() => {
    // the API answered 401: the token expired, the user was blocked or changed the password elsewhere
    setUnauthorizedHandler(() => signOut("expired"));
    if (!auth) return;
    // log out exactly when the token expires
    const ms = new Date(auth.expiresAt).getTime() - Date.now();
    const timer = setTimeout(() => signOut("expired"), Math.max(ms, 0));
    return () => clearTimeout(timer);
  }, [auth, signOut]);

  const value = useMemo<AuthState>(
    () => ({
      user: auth?.user ?? null,
      token: auth?.token ?? null,
      signedOutReason,
      signIn,
      signOut,
      updateUser,
      hasRole: (...roles) => !!auth && roles.includes(auth.user.role),
    }),
    [auth, signedOutReason, signIn, signOut, updateUser],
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

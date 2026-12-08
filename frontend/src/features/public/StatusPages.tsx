import type { ReactNode } from "react";
import { Link, isRouteErrorResponse, useRouteError } from "react-router";
import { Compass, ShieldX, TriangleAlert } from "lucide-react";
import type { Role } from "../../api/types";
import { homeFor, useAuth } from "../../auth/AuthContext";
import { Logo } from "../../components/AppShell";

const roleName = (r: Role) => r.replace("_", " ").toLowerCase();

function StatusPage({ icon, code, title, children }: { icon: ReactNode; code: string; title: string; children: ReactNode }) {
  const { user } = useAuth();
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 py-16 text-center">
      <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-accent-soft [&>svg]:size-7">{icon}</span>
      <p className="text-sm font-semibold text-ink-muted">{code}</p>
      <h1 className="mt-1 text-2xl font-bold">{title}</h1>
      <div className="mt-2 max-w-md text-ink-muted">{children}</div>
      <Link to={user ? homeFor(user.role) : "/"}
        className="mt-6 rounded-xl bg-primary px-5 py-2.5 font-semibold text-ink hover:bg-primary/90">
        {user ? "Go to my page" : "Go to the start page"}
      </Link>
    </div>
  );
}

/** Signed in, but this area belongs to another role. Shown inside the app shell. */
export function ForbiddenPage({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  return (
    <StatusPage icon={<ShieldX />} code="403" title="This page isn't for your account">
      It is for {roles.map(roleName).join(" / ")} accounts. You are signed in as{" "}
      <b className="text-ink">{user?.fullName}</b> ({user && roleName(user.role)}).
    </StatusPage>
  );
}

/** Unknown URL. Standalone page (works signed in or not). */
export function NotFoundPage() {
  return (
    <Standalone>
      <StatusPage icon={<Compass />} code="404" title="Page not found">
        The link may be old or mistyped.
      </StatusPage>
    </Standalone>
  );
}

/** Router error boundary: a crash in a page shows this instead of a blank screen. */
export function RouteErrorPage() {
  const error = useRouteError();
  if (isRouteErrorResponse(error) && error.status === 404) return <NotFoundPage />;
  console.error(error);
  return (
    <Standalone>
      <StatusPage icon={<TriangleAlert />} code="Error" title="Something went wrong">
        Please reload the page. If it keeps happening, tell support what you were doing.
      </StatusPage>
    </Standalone>
  );
}

function Standalone({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-full">
      <header className="border-b border-line bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center px-4"><Link to="/"><Logo /></Link></div>
      </header>
      {children}
    </div>
  );
}

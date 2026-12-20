import { roleName, tr } from "../../i18n";
import type { ReactNode } from "react";
import { Link, isRouteErrorResponse, useRouteError } from "react-router";
import { Compass, ShieldX, TriangleAlert } from "lucide-react";
import type { Role } from "../../api/types";
import { homeFor, useAuth } from "../../auth/AuthContext";
import { CONTAINER, Logo } from "../../components/AppShell";


function StatusPage({ icon, code, title, children }: { icon: ReactNode; code: string; title: string; children: ReactNode }) {
  const { user } = useAuth();
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center px-4 py-16 text-center">
      <span className="mb-6 flex size-16 items-center justify-center rounded-full bg-surface text-ink ring-1 ring-inset ring-line [&>svg]:size-7 [&>svg]:stroke-[1.5]">{icon}</span>
      <p className="eyebrow num">{code}</p>
      <h1 className="h2 mt-2">{title}</h1>
      <div className="mt-2 max-w-md text-muted">{children}</div>
      <Link to={user ? homeFor(user.role) : "/"} className="btn btn-primary mt-8">
        {user ? tr("Go to my page") : tr("Go to the start page")}
      </Link>
    </div>
  );
}

/** Signed in, but this area belongs to another role. Shown inside the app shell. */
export function ForbiddenPage({ roles }: { roles: Role[] }) {
  const { user } = useAuth();
  return (
    <StatusPage icon={<ShieldX />} code="403" title={tr("This page isn't for your account")}>
      {tr("It is for")} {roles.map(roleName).join(" / ")} {tr("accounts. You are signed in as")}{" "}
      <b className="text-ink">{user?.fullName}</b> ({user && roleName(user.role)}).
    </StatusPage>
  );
}

/** Unknown URL. Standalone page (works signed in or not). */
export function NotFoundPage() {
  return (
    <Standalone>
      <StatusPage icon={<Compass />} code="404" title={tr("Page not found")}>
        {tr("The link may be old or mistyped.")}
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
      <StatusPage icon={<TriangleAlert />} code="Error" title={tr("Something went wrong")}>
        {tr("Please reload the page. If it keeps happening, tell support what you were doing.")}
      </StatusPage>
    </Standalone>
  );
}

function Standalone({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-full">
      <header className="glass-bar sticky top-0 z-30">
        <div className={`${CONTAINER} flex h-16 items-center`}><Link to="/" className="logo-link"><Logo /></Link></div>
      </header>
      {children}
    </div>
  );
}

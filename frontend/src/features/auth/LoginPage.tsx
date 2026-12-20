import { tr } from "../../i18n";
import { useState, type FormEvent } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { login } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { homeFor, useAuth } from "../../auth/AuthContext";
import { SET_PASSWORD_PATH } from "../../auth/RequireRole";
import { Button, Card, ErrorBox, Field, Input, Notice } from "../../components/ui";
import { Logo } from "../../components/AppShell";

// Seeded accounts (dev profile only), so a demo needs no typing.
const DEMO = [
  { label: tr("Customer"), email: "customer@damdi.kz" },
  { label: tr("Restaurant staff"), email: "staff@damdi.kz" },
  { label: tr("Restaurant owner"), email: "owner@damdi.kz" },
  { label: tr("Courier"), email: "courier@damdi.kz" },
  { label: tr("Admin"), email: "admin@damdi.kz" },
];

export function LoginPage() {
  const { user, signIn } = useAuth();
  const navigate = useNavigate();
  // where RequireAuth sent us from (e.g. a restaurant link opened while logged out)
  const state = useLocation().state as { from?: string; expired?: boolean } | null;
  const from = state?.from;
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  async function submit(e: FormEvent, creds = { email, password }) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const auth = await login(creds.email, creds.password);
      signIn(auth);
      // a temporary password from the admin: straight to "set a new password"
      navigate(auth.user.mustChangePassword ? SET_PASSWORD_PATH : from ?? homeFor(auth.user.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center px-4 py-12">
      <div className="enter w-full max-w-md space-y-6">
        <div className="flex flex-col items-center gap-4 text-center">
          <Link to="/" className="logo-link"><Logo /></Link>
          <p className="text-sm text-muted">{tr("Food from the city's best kitchens, delivered.")}</p>
        </div>
        <Card className="p-6 sm:p-8">
          {state?.expired && (
            <Notice tone="ink" className="mb-6">{tr("Your session has ended. Please log in again.")}</Notice>
          )}
          <form className="space-y-4" onSubmit={submit}>
            <Field label={tr("Email")}>
              <Input type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </Field>
            <Field label={tr("Password")}>
              <Input type="password" autoComplete="current-password" value={password}
                onChange={(e) => setPassword(e.target.value)} required />
            </Field>
            {error && <ErrorBox>{error}</ErrorBox>}
            <Button type="submit" size="lg" loading={busy} className="w-full">{tr("Log in")}</Button>
          </form>
          <p className="mt-6 text-center text-sm text-muted">
            {tr("New here?")} <Link to="/register" state={{ from }} className="link">{tr("Create an account")}</Link>
          </p>
        </Card>
        <Card className="p-4 sm:p-6">
          <p className="eyebrow mb-4">{tr("Demo accounts · password demo1234")}</p>
          <div className="flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <Button key={d.email} variant="secondary" size="sm" disabled={busy}
                onClick={(e) => submit(e, { email: d.email, password: "demo1234" })}>
                {d.label}
              </Button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

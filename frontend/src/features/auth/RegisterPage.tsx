import { tr } from "../../i18n";
import { useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { register } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { Button, Card, ErrorBox, Field, Input } from "../../components/ui";
import { Logo } from "../../components/AppShell";

export function RegisterPage() {
  const { signIn } = useAuth();
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from;
  const [form, setForm] = useState({ fullName: "", email: "", phone: "", password: "" });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement>) => setForm({ ...form, [k]: e.target.value });

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      signIn(await register({ ...form, phone: form.phone || undefined }));
      navigate(from ?? "/restaurants", { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-6">
        <div className="flex justify-center"><Link to="/" className="logo-link"><Logo /></Link></div>
        <Card className="p-6 sm:p-8">
          <h1 className="mb-4 text-lg font-bold">{tr("Create your account")}</h1>
          <form className="space-y-4" onSubmit={submit}>
            <Field label={tr("Full name")}><Input value={form.fullName} onChange={set("fullName")} required autoComplete="name" /></Field>
            <Field label={tr("Email")}><Input type="email" value={form.email} onChange={set("email")} required autoComplete="email" /></Field>
            <Field label={tr("Phone (optional)")}><Input type="tel" value={form.phone} onChange={set("phone")} autoComplete="tel" /></Field>
            <Field label={tr("Password")} hint={tr("At least 8 characters")}>
              <Input type="password" value={form.password} onChange={set("password")} required minLength={8} autoComplete="new-password" />
            </Field>
            {error && <ErrorBox>{error}</ErrorBox>}
            <Button type="submit" loading={busy} className="w-full">{tr("Sign up")}</Button>
          </form>
          <p className="mt-6 text-center text-sm text-muted">
            {tr("Have an account?")} <Link to="/login" state={{ from }} className="link">{tr("Log in")}</Link>
          </p>
        </Card>
      </div>
    </div>
  );
}

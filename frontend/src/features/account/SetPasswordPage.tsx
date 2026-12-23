import { tr } from "../../i18n";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router";
import { changePassword } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { homeFor, useAuth } from "../../auth/AuthContext";
import { Logo } from "../../components/AppShell";
import { Button, ErrorBox, Field, Input } from "../../components/ui";

/**
 * The only screen for someone who logged in with a temporary password from the admin
 * (RequireAuth sends them here from every other page). The temporary password is not asked
 * again: the user typed it a moment ago to get here, and the server knows this account is
 * in "must change" state.
 */
export function SetPasswordPage() {
  const { user, signIn, signOut } = useAuth();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [repeat, setRepeat] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!user) return null;   // RequireAuth handles this
  if (!user.mustChangePassword) return <Navigate to={homeFor(user.role)} replace />;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (password !== repeat) {
      setError(tr("The two passwords are not the same."));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const auth = await changePassword({ newPassword: password });
      signIn(auth);   // a new token without the temporary-password mark
      navigate(homeFor(auth.user.role), { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-full justify-center px-4 pb-12 pt-10 sm:pt-20">
      <div className="w-full max-w-sm">
        <Logo />
        <div>
          <div className="mb-6 mt-6">
            <div>
              <h1 className="h1">{tr("Set a new password")}</h1>
              <p className="mt-1.5 text-[15px] text-muted">
                {tr("Hi")} {user.fullName.split(" ")[0]}{tr(", you logged in with a temporary password. Choose your own to continue.")}
              </p>
            </div>
          </div>
          <form className="space-y-4" onSubmit={submit}>
            <Field label={tr("New password")} hint={tr("At least 8 characters")}>
              <Input type="password" autoComplete="new-password" minLength={8} required autoFocus
                value={password} onChange={(e) => setPassword(e.target.value)} />
            </Field>
            <Field label={tr("Repeat the new password")}>
              <Input type="password" autoComplete="new-password" minLength={8} required
                value={repeat} onChange={(e) => setRepeat(e.target.value)} />
            </Field>
            {error && <ErrorBox>{error}</ErrorBox>}
            <Button type="submit" loading={busy} className="w-full">{tr("Save and continue")}</Button>
          </form>
          <button onClick={() => signOut("manual")} className="btn btn-ghost mt-4 w-full">
            {tr("Log out")}
          </button>
        </div>
      </div>
    </div>
  );
}

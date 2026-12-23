import { roleName, tr } from "../../i18n";
import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { changePassword, updateMe } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { Language } from "../../components/Language";
import { Button, Card, ErrorBox, Field, Input, PageHeader } from "../../components/ui";


/** Every role: own name and phone, and changing the password. */
export function AccountPage() {
  const { user, signOut } = useAuth();
  if (!user) return null;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={tr("Account")} subtitle={`${user.email} · ${roleName(user.role)}`} />
      <div className="space-y-6">
        <Profile />
        <Password />
        {/* on wide screens both are in the header */}
        <div className="border-t border-line-soft lg:hidden">
          <Language row />
          <button type="button" className="min-h-13 w-full text-left text-danger" onClick={() => signOut("manual")}>{tr("Log out")}</button>
        </div>
      </div>
    </div>
  );
}

function Profile() {
  const { user, updateUser } = useAuth();
  const [fullName, setFullName] = useState(user!.fullName);
  const [phone, setPhone] = useState(user!.phone ?? "");
  const save = useMutation({
    mutationFn: () => updateMe({ fullName: fullName.trim(), phone: phone.trim() }),
    onSuccess: updateUser,
  });
  const dirty = fullName.trim() !== user!.fullName || phone.trim() !== (user!.phone ?? "");
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <Card className="card-pad">
      <h2 className="h3 mb-4">{tr("Profile")}</h2>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label={tr("Full name")}><Input required maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
        <Field label={tr("Phone")} hint={tr("Leave empty to remove it")}>
          <Input type="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+7 701 000 00 00" />
        </Field>
        {save.error && <div className="sm:col-span-2"><ErrorBox>{errorMessage(save.error)}</ErrorBox></div>}
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" loading={save.isPending} disabled={!dirty}>{tr("Save profile")}</Button>
          {save.isSuccess && !dirty && <span className="text-sm font-semibold text-ink" role="status">{tr("Saved.")}</span>}
        </div>
      </form>
    </Card>
  );
}

function Password() {
  const { signIn } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [mismatch, setMismatch] = useState(false);
  const change = useMutation({
    mutationFn: () => changePassword({ currentPassword: current, newPassword: next }),
    onSuccess: (auth) => {
      signIn(auth);   // new token; every other session of this account has ended
      setCurrent(""); setNext(""); setRepeat("");
    },
  });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setMismatch(next !== repeat);
    if (next === repeat) change.mutate();
  };

  return (
    <Card className="card-pad">
      <h2 className="h3">{tr("Password")}</h2>
      <p className="mb-4 text-sm text-muted">{tr("Changing it logs you out on your other devices.")}</p>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2 sm:max-w-[calc(50%-0.5rem)]">
          <Field label={tr("Current password")}>
            <Input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
        </div>
        <Field label={tr("New password")} hint={tr("At least 8 characters")}>
          <Input type="password" autoComplete="new-password" minLength={8} required value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label={tr("Repeat the new password")}>
          <Input type="password" autoComplete="new-password" minLength={8} required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </Field>
        {mismatch && <div className="sm:col-span-2"><ErrorBox>{tr("The two new passwords are not the same.")}</ErrorBox></div>}
        {change.error && <div className="sm:col-span-2"><ErrorBox>{errorMessage(change.error)}</ErrorBox></div>}
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" loading={change.isPending}>{tr("Change password")}</Button>
          {change.isSuccess && <span className="text-sm font-semibold text-ink" role="status">{tr("Password changed.")}</span>}
        </div>
      </form>
    </Card>
  );
}

import { useState, type FormEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { changePassword, updateMe } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { Button, Card, ErrorBox, Field, Input, PageHeader } from "../../components/ui";

const roleName = (r: string) => r.replace("_", " ").toLowerCase();

/** Every role: own name and phone, and changing the password. */
export function AccountPage() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Account" subtitle={`${user.email} · ${roleName(user.role)}`} />
      <div className="space-y-6">
        <Profile />
        <Password />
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
      <h2 className="h3 mb-6">Profile</h2>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <Field label="Full name"><Input required maxLength={120} value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
        <Field label="Phone" hint="Leave empty to remove it">
          <Input type="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+7 701 000 00 00" />
        </Field>
        {save.error && <div className="sm:col-span-2"><ErrorBox>{errorMessage(save.error)}</ErrorBox></div>}
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" loading={save.isPending} disabled={!dirty}>Save profile</Button>
          {save.isSuccess && !dirty && <span className="text-sm font-semibold text-ink" role="status">Saved.</span>}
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
      <h2 className="h3">Password</h2>
      <p className="mb-4 text-sm text-muted">Changing it logs you out on your other devices.</p>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2">
        <div className="sm:col-span-2 sm:max-w-[calc(50%-0.5rem)]">
          <Field label="Current password">
            <Input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
        </div>
        <Field label="New password" hint="At least 8 characters">
          <Input type="password" autoComplete="new-password" minLength={8} required value={next} onChange={(e) => setNext(e.target.value)} />
        </Field>
        <Field label="Repeat the new password">
          <Input type="password" autoComplete="new-password" minLength={8} required value={repeat} onChange={(e) => setRepeat(e.target.value)} />
        </Field>
        {mismatch && <div className="sm:col-span-2"><ErrorBox>The two new passwords are not the same.</ErrorBox></div>}
        {change.error && <div className="sm:col-span-2"><ErrorBox>{errorMessage(change.error)}</ErrorBox></div>}
        <div className="flex items-center gap-3 sm:col-span-2">
          <Button type="submit" loading={change.isPending}>Change password</Button>
          {change.isSuccess && <span className="text-sm font-semibold text-ink" role="status">Password changed.</span>}
        </div>
      </form>
    </Card>
  );
}

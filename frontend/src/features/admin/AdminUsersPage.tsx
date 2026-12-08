import { useState, type FormEvent } from "react";
import { Link } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createUser, listRestaurants, listUsers, resetUserPassword, updateUser } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Role, User } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Button, Card, Dialog, ErrorBox, Field, Input, PageHeader, Select, Spinner } from "../../components/ui";
import { dateTime } from "../../lib/format";

const ROLES: Role[] = ["CUSTOMER", "RESTAURANT_STAFF", "RESTAURANT_OWNER", "COURIER", "ADMIN"];
const roleName = (r: string) => r.replace("_", " ").toLowerCase();

export function AdminUsersPage() {
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const [role, setRole] = useState("");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<User | null>(null);
  const [resetting, setResetting] = useState<User | null>(null);
  const users = useQuery({ queryKey: ["users", role], queryFn: () => listUsers(role || undefined) });
  const restaurants = useQuery({ queryKey: ["restaurants-all"], queryFn: () => listRestaurants("", true) });
  const restaurantName = (id: string | null) => restaurants.data?.find((r) => r.id === id)?.name;
  const block = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => updateUser(id, { enabled }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["couriers"] });   // a blocked courier goes inactive
    },
  });

  return (
    <div>
      <PageHeader title="Users" actions={<Button onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "Add user"}</Button>} />
      {adding && <NewUser onDone={() => setAdding(false)} />}
      <Select value={role} onChange={(e) => setRole(e.target.value)} className="mb-4 sm:max-w-60" aria-label="Filter by role">
        <option value="">All roles</option>
        {ROLES.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
      </Select>
      {block.error && <ErrorBox>{errorMessage(block.error)}</ErrorBox>}
      {users.isLoading && <Spinner />}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[820px] text-sm">
          <thead className="border-b border-line text-left text-xs text-ink-muted">
            <tr>{["Name", "Email", "Role", "Restaurant", "Status", "Created", ""].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {users.data?.map((u) => (
              <tr key={u.id} aria-label={u.email} className={u.enabled ? "" : "bg-line/30"}>
                <td className="px-4 py-3 font-semibold">{u.fullName}</td>
                <td className="px-4 py-3 text-ink-muted">{u.email}</td>
                <td className="px-4 py-3">{roleName(u.role)}</td>
                <td className="px-4 py-3 text-ink-muted">{restaurantName(u.restaurantId) ?? "—"}</td>
                <td className="px-4 py-3"><UserStatus user={u} /></td>
                <td className="whitespace-nowrap px-4 py-3 text-ink-muted">{dateTime(u.createdAt)}</td>
                <td className="px-4 py-3">
                  <div className="flex justify-end gap-1.5 whitespace-nowrap">
                    <Link to={`/admin/audit?targetId=${u.id}`} className="rounded-lg px-2 py-1.5 text-xs font-semibold text-ink-muted hover:bg-primary-soft">
                      History
                    </Link>
                    <Button variant="secondary" className="px-2.5 py-1.5 text-xs" onClick={() => setEditing(u)}>Edit</Button>
                    {u.id !== me?.id && (
                      <>
                        <Button variant="secondary" className="px-2.5 py-1.5 text-xs" onClick={() => setResetting(u)}>Reset password</Button>
                        <Button variant={u.enabled ? "danger" : "secondary"} className="px-2.5 py-1.5 text-xs"
                          loading={block.isPending && block.variables?.id === u.id}
                          onClick={() => block.mutate({ id: u.id, enabled: !u.enabled })}>
                          {u.enabled ? "Block" : "Unblock"}
                        </Button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      {editing && <EditUser user={editing} onClose={() => setEditing(null)} />}
      {resetting && <ResetPassword user={resetting} onClose={() => setResetting(null)} />}
    </div>
  );
}

function UserStatus({ user }: { user: User }) {
  const locked = user.lockedUntil && new Date(user.lockedUntil) > new Date();
  const badges: [string, string, string?][] = [];
  if (!user.enabled) badges.push(["Blocked", "bg-danger-soft text-danger"]);
  if (locked) badges.push(["Locked", "bg-accent-soft", `Too many wrong passwords, until ${dateTime(user.lockedUntil!)}`]);
  if (user.mustChangePassword) badges.push(["New password due", "bg-primary-soft", "Logged in with a temporary password"]);
  if (badges.length === 0) return <span className="text-ink-muted">Active</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {badges.map(([text, cls, title]) => (
        <span key={text} title={title} className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{text}</span>
      ))}
    </span>
  );
}

function EditUser({ user, onClose }: { user: User; onClose: () => void }) {
  const queryClient = useQueryClient();
  const restaurants = useQuery({ queryKey: ["restaurants-all"], queryFn: () => listRestaurants("", true) });
  const [fullName, setFullName] = useState(user.fullName);
  const [phone, setPhone] = useState(user.phone ?? "");
  const [restaurantId, setRestaurantId] = useState(user.restaurantId ?? "");
  const hasRestaurant = user.role === "RESTAURANT_STAFF" || user.role === "RESTAURANT_OWNER";
  const save = useMutation({
    mutationFn: () => updateUser(user.id, {
      fullName: fullName.trim(),
      phone: phone.trim(),
      restaurantId: hasRestaurant && restaurantId ? restaurantId : undefined,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["couriers"] });
      onClose();
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <Dialog title={`Edit ${user.email}`} onClose={onClose} busy={save.isPending}>
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name"><Input required maxLength={120} autoFocus value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
        <Field label="Phone" hint="Leave empty to remove it"><Input type="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        {hasRestaurant && (
          <Field label="Restaurant">
            <Select required value={restaurantId} onChange={(e) => setRestaurantId(e.target.value)}>
              {restaurants.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
        )}
        {save.error && <ErrorBox>{errorMessage(save.error)}</ErrorBox>}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={onClose} disabled={save.isPending}>Cancel</Button>
          <Button type="submit" loading={save.isPending}>Save</Button>
        </div>
      </form>
    </Dialog>
  );
}

/** Asks first; then shows the temporary password once (it is not stored in plain text anywhere). */
function ResetPassword({ user, onClose }: { user: User; onClose: () => void }) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);
  const reset = useMutation({
    mutationFn: () => resetUserPassword(user.id),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });
  const temporary = reset.data?.temporaryPassword;
  const copy = async () => {
    await navigator.clipboard?.writeText(temporary!);
    setCopied(true);
  };

  return (
    <Dialog title={temporary ? `Temporary password for ${user.fullName}` : `Reset the password of ${user.fullName}?`}
      onClose={onClose} busy={reset.isPending}>
      {!temporary ? (
        <>
          <p className="mb-4 text-sm text-ink-muted">
            They get a temporary password and must choose a new one at the next login. They are logged out
            everywhere now, and a login lock is lifted.
          </p>
          {reset.error && <ErrorBox>{errorMessage(reset.error)}</ErrorBox>}
          <div className="mt-4 flex justify-end gap-2">
            <Button variant="secondary" onClick={onClose}>Cancel</Button>
            <Button variant="danger" loading={reset.isPending} onClick={() => reset.mutate()}>Reset password</Button>
          </div>
        </>
      ) : (
        <>
          <p className="mb-3 text-sm">Give it to them in person or by phone. <b>It is shown only once.</b></p>
          <div className="flex items-center gap-2">
            <code aria-label="Temporary password" className="flex-1 rounded-xl bg-primary-soft px-4 py-3 text-center font-mono text-lg tracking-wider">
              {temporary}
            </code>
            <Button variant="secondary" onClick={copy}>{copied ? "Copied" : "Copy"}</Button>
          </div>
          <div className="mt-5 flex justify-end"><Button onClick={onClose}>Done</Button></div>
        </>
      )}
    </Dialog>
  );
}

function NewUser({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const restaurants = useQuery({ queryKey: ["restaurants-all"], queryFn: () => listRestaurants("", true) });
  const [form, setForm] = useState({
    fullName: "", email: "", password: "", phone: "", role: "COURIER" as Role, restaurantId: "", vehicle: "BICYCLE",
  });
  const set = (k: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setForm({ ...form, [k]: e.target.value });
  const needsRestaurant = form.role === "RESTAURANT_STAFF" || form.role === "RESTAURANT_OWNER";
  const create = useMutation({
    mutationFn: () => createUser({
      fullName: form.fullName, email: form.email, password: form.password, phone: form.phone || undefined,
      role: form.role,
      restaurantId: needsRestaurant ? form.restaurantId : undefined,
      vehicle: form.role === "COURIER" ? form.vehicle : undefined,
    }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["users"] }); queryClient.invalidateQueries({ queryKey: ["couriers"] }); onDone(); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate(); };

  return (
    <Card className="mb-6 p-5">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Full name"><Input required value={form.fullName} onChange={set("fullName")} /></Field>
        <Field label="Email"><Input required type="email" value={form.email} onChange={set("email")} /></Field>
        <Field label="Initial password" hint="At least 8 characters"><Input required minLength={8} value={form.password} onChange={set("password")} /></Field>
        <Field label="Phone"><Input value={form.phone} onChange={set("phone")} /></Field>
        <Field label="Role">
          <Select value={form.role} onChange={set("role")}>{ROLES.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}</Select>
        </Field>
        {needsRestaurant && (
          <Field label="Restaurant">
            <Select required value={form.restaurantId} onChange={set("restaurantId")}>
              <option value="">Choose…</option>
              {restaurants.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
        )}
        {form.role === "COURIER" && (
          <Field label="Vehicle">
            <Select value={form.vehicle} onChange={set("vehicle")}>
              {["BICYCLE", "SCOOTER", "CAR", "FOOT"].map((v) => <option key={v} value={v}>{v.toLowerCase()}</option>)}
            </Select>
          </Field>
        )}
        {create.error && <div className="sm:col-span-2 lg:col-span-3"><ErrorBox>{errorMessage(create.error)}</ErrorBox></div>}
        <div className="sm:col-span-2 lg:col-span-3"><Button type="submit" loading={create.isPending}>Create user</Button></div>
      </form>
    </Card>
  );
}

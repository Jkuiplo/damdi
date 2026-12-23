import { roleName, tr } from "../../i18n";
import { useId, useRef, useState, type FormEvent } from "react";
import { Link } from "react-router";
import { History, KeyRound, Pencil } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createUser, listRestaurants, listUsers, resetUserPassword, updateUser } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Role, User } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Overlay, useOverlayClose } from "../../components/Overlay";
import { Button, Card, ErrorBox, Field, IconButton, Input, PageHeader, Pill, Select, Spinner } from "../../components/ui";
import { dateTime } from "../../lib/format";

const ROLES: Role[] = ["CUSTOMER", "RESTAURANT_STAFF", "RESTAURANT_OWNER", "COURIER", "ADMIN"];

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
      <PageHeader title={tr("Users")} actions={<Button variant={adding ? "secondary" : "primary"} onClick={() => setAdding((a) => !a)}>{adding ? tr("Close") : tr("Add user")}</Button>} />
      {adding && <NewUser onDone={() => setAdding(false)} />}
      <Select value={role} onChange={(e) => setRole(e.target.value)} className="mb-6 sm:max-w-64" aria-label={tr("Filter by role")}>
        <option value="">{tr("All roles")}</option>
        {ROLES.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
      </Select>
      {block.error && <div className="mb-4"><ErrorBox>{errorMessage(block.error)}</ErrorBox></div>}
      {users.isLoading && <Spinner />}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[860px] text-[15px]">
          <thead className="text-left">
            <tr>{[tr("Person name"), tr("Role"), tr("Restaurant"), tr("Status"), tr("Created"), ""].map((h) => <th key={h} className="eyebrow px-4 py-3">{h}</th>)}</tr>
          </thead>
          <tbody>
            {users.data?.map((u) => (
              <tr key={u.id} aria-label={u.email} className={`row-hover border-t border-line-soft ${u.enabled ? "" : "bg-surface-2 text-muted"}`}>
                <td className="px-4 py-3"><span className="block font-semibold">{u.fullName}</span><span className="block text-sm text-muted">{u.email}</span></td>
                <td className="px-4 py-3">{roleName(u.role)}</td>
                <td className="px-4 py-3 text-muted">{restaurantName(u.restaurantId) ?? "—"}</td>
                <td className="px-4 py-3"><UserStatus user={u} /></td>
                <td className="num whitespace-nowrap px-4 py-3 text-muted">{dateTime(u.createdAt)}</td>
                <td className="px-4 py-2">
                  <div className="flex justify-end gap-1 whitespace-nowrap">
                    <Link to={`/admin/audit?targetId=${u.id}`} className="icon-btn" aria-label={tr("History")} data-tooltip="History">
                      <History className="size-4" aria-hidden />
                    </Link>
                    <IconButton label={tr("Edit")} onClick={() => setEditing(u)}><Pencil className="size-4" aria-hidden /></IconButton>
                    {u.id !== me?.id && (
                      <>
                        <IconButton label={tr("Reset password")} onClick={() => setResetting(u)}><KeyRound className="size-4" aria-hidden /></IconButton>
                        <Button variant={u.enabled ? "danger" : "secondary"} size="sm" className="ml-1 min-w-24 px-3"
                          loading={block.isPending && block.variables?.id === u.id}
                          onClick={() => block.mutate({ id: u.id, enabled: !u.enabled })}>
                          {u.enabled ? tr("Block") : tr("Unblock")}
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
  const badges: [string, "danger" | "ink" | "tint", string?][] = [];
  if (!user.enabled) badges.push([tr("Blocked"), "danger"]);
  if (locked) badges.push([tr("Locked"), "ink", tr("Too many wrong passwords, until {{v0}}", { v0: dateTime(user.lockedUntil!) })]);
  if (user.mustChangePassword) badges.push([tr("New password due"), "tint", tr("Logged in with a temporary password")]);
  if (badges.length === 0) return <span className="text-muted">{tr("Active")}</span>;
  return (
    <span className="flex flex-wrap gap-1">
      {badges.map(([text, tone, title]) => <Pill key={text} tone={tone} title={title}>{text}</Pill>)}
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
  const formId = useId();
  const closeRef = useRef<((force?: boolean) => void) | null>(null);
  const save = useMutation({
    mutationFn: () => updateUser(user.id, {
      fullName: fullName.trim(),
      phone: phone.trim(),
      restaurantId: hasRestaurant && restaurantId ? restaurantId : undefined,
    }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["users"] });
      queryClient.invalidateQueries({ queryKey: ["couriers"] });
      closeRef.current?.(true);
    },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate(); };

  return (
    <Overlay title={tr("Edit {{v0}}", { v0: user.email })} onClose={onClose} busy={save.isPending} closeRef={closeRef}
      footer={<DialogButtons formId={formId} busy={save.isPending} />}>
      <form id={formId} onSubmit={submit} className="space-y-4 px-4 pb-6 sm:px-6">
        <Field label={tr("Full name")}><Input required maxLength={120} autoFocus value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>
        <Field label={tr("Phone")} hint={tr("Leave empty to remove it")}><Input type="tel" maxLength={30} value={phone} onChange={(e) => setPhone(e.target.value)} /></Field>
        {hasRestaurant && (
          <Field label={tr("Restaurant")}>
            <Select required value={restaurantId} onChange={(e) => setRestaurantId(e.target.value)}>
              {restaurants.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
        )}
        {save.error && <ErrorBox>{errorMessage(save.error)}</ErrorBox>}
      </form>
    </Overlay>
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
    <Overlay kind="modal" title={temporary ? tr("Temporary password for {{v0}}", { v0: user.fullName }) : tr("Reset the password of {{v0}}?", { v0: user.fullName })}
      onClose={onClose} busy={reset.isPending}>
      <div className="px-4 pb-6 sm:px-6">
      {!temporary ? (
        <>
          <p className="mb-4 text-[15px] text-muted">
            {tr("They get a temporary password and must choose a new one at the next login. They are logged out everywhere now, and a login lock is lifted.")}
          </p>
          {reset.error && <ErrorBox>{errorMessage(reset.error)}</ErrorBox>}
          <CloseWith label={tr("Cancel")} variant="ghost">
            <Button variant="danger" className="bg-danger-tint text-danger-hover" loading={reset.isPending} onClick={() => reset.mutate()}>{tr("Reset password")}</Button>
          </CloseWith>
        </>
      ) : (
        <>
          <p className="mb-4 text-[15px]">{tr("Give it to them in person or by phone.")} <b>{tr("It is shown only once.")}</b></p>
          <div className="flex items-center gap-2">
            <code aria-label={tr("Temporary password")} className="num min-w-0 flex-1 break-all rounded-[var(--radius-field)] bg-surface-2 px-4 py-3 text-center font-mono text-lg tracking-wider ring-1 ring-inset ring-line">
              {temporary}
            </code>
            <Button variant="secondary" onClick={copy}>{copied ? tr("Copied") : tr("Copy")}</Button>
          </div>
          <CloseWith label={tr("Done")} variant="primary" />
        </>
      )}
      </div>
    </Overlay>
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
    <Card box className="enter card-pad mb-8">
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={tr("Full name")}><Input required value={form.fullName} onChange={set("fullName")} /></Field>
        <Field label={tr("Email")}><Input required type="email" value={form.email} onChange={set("email")} /></Field>
        <Field label={tr("Initial password")} hint={tr("At least 8 characters")}><Input required minLength={8} value={form.password} onChange={set("password")} /></Field>
        <Field label={tr("Phone")}><Input value={form.phone} onChange={set("phone")} /></Field>
        <Field label={tr("Role")}>
          <Select value={form.role} onChange={set("role")}>{ROLES.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}</Select>
        </Field>
        {needsRestaurant && (
          <Field label={tr("Restaurant")}>
            <Select required value={form.restaurantId} onChange={set("restaurantId")}>
              <option value="">{tr("Choose…")}</option>
              {restaurants.data?.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
            </Select>
          </Field>
        )}
        {form.role === "COURIER" && (
          <Field label={tr("Vehicle")}>
            <Select value={form.vehicle} onChange={set("vehicle")}>
              {["BICYCLE", "SCOOTER", "CAR", "FOOT"].map((v) => <option key={v} value={v}>{tr(v.toLowerCase())}</option>)}
            </Select>
          </Field>
        )}
        {create.error && <div className="sm:col-span-2 lg:col-span-3"><ErrorBox>{errorMessage(create.error)}</ErrorBox></div>}
        <div className="sm:col-span-2 lg:col-span-3"><Button type="submit" loading={create.isPending}>{tr("Create user")}</Button></div>
      </form>
    </Card>
  );
}

/** Cancel + Save in the overlay's sticky footer; Save submits the form by id. */
function DialogButtons({ formId, busy }: { formId: string; busy: boolean }) {
  const close = useOverlayClose();
  return (
    <div className="flex justify-end gap-2">
      <Button type="button" variant="ghost" onClick={close} disabled={busy}>{tr("Cancel")}</Button>
      <Button type="submit" form={formId} loading={busy} className="min-w-28">{tr("Save")}</Button>
    </div>
  );
}

/** A button that closes the surrounding overlay (with its animation), plus optional others after it. */
function CloseWith({ label, variant, children }: { label: string; variant: "primary" | "ghost"; children?: React.ReactNode }) {
  const close = useOverlayClose();
  return (
    <div className="mt-6 flex justify-end gap-2">
      <Button variant={variant} onClick={close}>{label}</Button>
      {children}
    </div>
  );
}

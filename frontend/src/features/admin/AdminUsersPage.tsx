import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createUser, listRestaurants, listUsers, updateUser } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Role } from "../../api/types";
import { useAuth } from "../../auth/AuthContext";
import { Button, Card, ErrorBox, Field, Input, PageHeader, Select, Spinner } from "../../components/ui";
import { dateTime } from "../../lib/format";

const ROLES: Role[] = ["CUSTOMER", "RESTAURANT_STAFF", "RESTAURANT_OWNER", "COURIER", "ADMIN"];
const roleName = (r: string) => r.replace("_", " ").toLowerCase();

export function AdminUsersPage() {
  const { user: me } = useAuth();
  const queryClient = useQueryClient();
  const [role, setRole] = useState("");
  const [adding, setAdding] = useState(false);
  const users = useQuery({ queryKey: ["users", role], queryFn: () => listUsers(role || undefined) });
  const restaurants = useQuery({ queryKey: ["restaurants-all"], queryFn: () => listRestaurants("", true) });
  const restaurantName = (id: string | null) => restaurants.data?.find((r) => r.id === id)?.name;
  const toggle = useMutation({
    mutationFn: ({ id, enabled }: { id: string; enabled: boolean }) => updateUser(id, { enabled }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["users"] }),
  });

  return (
    <div>
      <PageHeader title="Users" actions={<Button onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "Add user"}</Button>} />
      {adding && <NewUser onDone={() => setAdding(false)} />}
      <Select value={role} onChange={(e) => setRole(e.target.value)} className="mb-4 sm:max-w-60" aria-label="Filter by role">
        <option value="">All roles</option>
        {ROLES.map((r) => <option key={r} value={r}>{roleName(r)}</option>)}
      </Select>
      {toggle.error && <ErrorBox>{errorMessage(toggle.error)}</ErrorBox>}
      {users.isLoading && <Spinner />}
      <Card className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-sm">
          <thead className="border-b border-line text-left text-xs text-ink-muted">
            <tr>{["Name", "Email", "Role", "Restaurant", "Created", ""].map((h) => <th key={h} className="px-4 py-3 font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody className="divide-y divide-line">
            {users.data?.map((u) => (
              <tr key={u.id} className={u.enabled ? "" : "opacity-50"}>
                <td className="px-4 py-3 font-semibold">{u.fullName}</td>
                <td className="px-4 py-3 text-ink-muted">{u.email}</td>
                <td className="px-4 py-3">{roleName(u.role)}</td>
                <td className="px-4 py-3 text-ink-muted">{restaurantName(u.restaurantId) ?? "—"}</td>
                <td className="px-4 py-3 text-ink-muted">{dateTime(u.createdAt)}</td>
                <td className="px-4 py-3 text-right">
                  {u.id !== me?.id && (
                    <Button variant={u.enabled ? "danger" : "secondary"} className="py-1.5"
                      onClick={() => toggle.mutate({ id: u.id, enabled: !u.enabled })}>
                      {u.enabled ? "Disable" : "Enable"}
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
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

import { useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createRestaurant, listRestaurants, setRestaurantActive } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { Button, Card, ErrorBox, Field, Input, PageHeader, Spinner } from "../../components/ui";
import { runtimeConfig } from "../../lib/runtimeConfig";
import { LocationPicker } from "../../map/LocationPicker";

export function AdminRestaurantsPage() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ["restaurants-all"], queryFn: () => listRestaurants("", true) });
  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => setRestaurantActive(id, active),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["restaurants-all"] }),
  });
  const [adding, setAdding] = useState(false);

  return (
    <div>
      <PageHeader title="Restaurants" actions={<Button onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "Add restaurant"}</Button>} />
      {adding && <NewRestaurant onDone={() => setAdding(false)} />}
      {toggle.error && <ErrorBox>{errorMessage(toggle.error)}</ErrorBox>}
      {list.isLoading && <Spinner />}
      <div className="grid gap-3 md:grid-cols-2">
        {list.data?.map((r) => (
          <Card key={r.id} className="flex items-center gap-4 p-4">
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{r.name} <span className="font-normal text-ink-muted">· {r.cuisine}</span></p>
              <p className="truncate text-sm text-ink-muted">{r.address}</p>
            </div>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.active ? "bg-primary-soft" : "bg-danger-soft text-danger"}`}>
              {r.active ? "Active" : "Hidden"}
            </span>
            <Button variant="secondary" onClick={() => toggle.mutate({ id: r.id, active: !r.active })}>
              {r.active ? "Deactivate" : "Activate"}
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}

function NewRestaurant({ onDone }: { onDone: () => void }) {
  const queryClient = useQueryClient();
  const [lng, lat] = runtimeConfig().mapCenter;
  const [form, setForm] = useState({ name: "", cuisine: "", address: "", description: "", avgPrepMinutes: 20 });
  const [pos, setPos] = useState({ lat, lng });
  const create = useMutation({
    mutationFn: () => createRestaurant({ ...form, lat: pos.lat, lng: pos.lng }),
    onSuccess: () => { queryClient.invalidateQueries({ queryKey: ["restaurants-all"] }); onDone(); },
  });
  const submit = (e: FormEvent) => { e.preventDefault(); create.mutate(); };
  return (
    <Card className="mb-6 p-5">
      <form onSubmit={submit} className="grid gap-4 md:grid-cols-2">
        <div className="space-y-3">
          <Field label="Name"><Input required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Cuisine"><Input required value={form.cuisine} onChange={(e) => setForm({ ...form, cuisine: e.target.value })} /></Field>
          <Field label="Address"><Input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} /></Field>
          <Field label="Description"><Input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></Field>
          <Field label="Average preparation time (min)">
            <Input type="number" min={1} max={180} value={form.avgPrepMinutes}
              onChange={(e) => setForm({ ...form, avgPrepMinutes: Number(e.target.value) })} />
          </Field>
        </div>
        <div>
          <p className="mb-1 text-sm font-medium">Location (click the map)</p>
          <LocationPicker value={pos} onChange={setPos} className="h-72" />
        </div>
        {create.error && <div className="md:col-span-2"><ErrorBox>{errorMessage(create.error)}</ErrorBox></div>}
        <div className="md:col-span-2"><Button type="submit" loading={create.isPending}>Create restaurant</Button></div>
      </form>
    </Card>
  );
}

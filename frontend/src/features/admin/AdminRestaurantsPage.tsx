import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createRestaurant, listRestaurants, setRestaurantActive } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Restaurant } from "../../api/types";
import { Picture } from "../../components/Picture";
import { Button, Card, ErrorBox, PageHeader, Spinner } from "../../components/ui";
import { openLabel } from "../../lib/openingHours";
import { RestaurantForm } from "../manage/RestaurantForm";

export function AdminRestaurantsPage() {
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const list = useQuery({ queryKey: ["restaurants-all"], queryFn: () => listRestaurants("", true) });
  const toggle = useMutation({
    mutationFn: ({ id, active }: { id: string; active: boolean }) => setRestaurantActive(id, active),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ["restaurants-all"] }),
  });
  const [adding, setAdding] = useState(false);

  return (
    <div>
      <PageHeader title="Restaurants" actions={<Button onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "Add restaurant"}</Button>} />
      {adding && (
        <Card label="New restaurant" className="mb-6 p-5">
          <RestaurantForm submitLabel="Create restaurant"
            onSave={async (d) => {
              const r = await createRestaurant(d);
              await queryClient.invalidateQueries({ queryKey: ["restaurants-all"] });
              navigate(`/admin/restaurants/${r.id}`);   // next: hours and menu
            }} />
        </Card>
      )}
      {toggle.error && <ErrorBox>{errorMessage(toggle.error)}</ErrorBox>}
      {list.isLoading && <Spinner />}
      <div className="grid gap-3 md:grid-cols-2">
        {list.data?.map((r) => (
          <Card key={r.id} label={r.name} className="flex flex-wrap items-center gap-3 p-4">
            <Picture src={r.imageUrl} text={r.name} className="size-12 shrink-0 rounded-lg text-sm" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold">{r.name} <span className="font-normal text-ink-muted">· {r.cuisine}</span></p>
              <p className="truncate text-sm text-ink-muted">{r.address}</p>
              <StatusLine r={r} />
            </div>
            <Link to={`/admin/restaurants/${r.id}`}
              className="rounded-xl border border-line px-4 py-2.5 text-sm font-semibold hover:bg-primary-soft">Edit</Link>
            <Button variant="secondary" onClick={() => toggle.mutate({ id: r.id, active: !r.active })}>
              {r.active ? "Deactivate" : "Activate"}
            </Button>
          </Card>
        ))}
      </div>
    </div>
  );
}

function StatusLine({ r }: { r: Restaurant }) {
  const tone = !r.active ? "bg-danger-soft text-danger" : r.openNow ? "bg-primary-soft" : "bg-accent-soft";
  return (
    <span className={`mt-1 inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${tone}`}>
      {r.active ? openLabel(r) : "Hidden from customers"}
    </span>
  );
}

import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createRestaurant, listRestaurants, partnerRequest, setRestaurantActive, updatePartnerRequest } from "../../api/endpoints";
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
  // "Create restaurant" from a partner request: /admin/restaurants?fromRequest=<id>
  const [params] = useSearchParams();
  const fromRequest = params.get("fromRequest");
  const request = useQuery({ queryKey: ["partner-request", fromRequest], queryFn: () => partnerRequest(fromRequest!), enabled: !!fromRequest });
  const [adding, setAdding] = useState(!!fromRequest);
  const [linkProblem, setLinkProblem] = useState<{ restaurantId: string; error: string } | null>(null);
  const prefill = request.data && {
    name: request.data.restaurantName,
    phone: request.data.contactKind === "PHONE" ? request.data.contact : undefined,
  };

  return (
    <div>
      <PageHeader title="Restaurants" actions={<Button onClick={() => setAdding((a) => !a)}>{adding ? "Close" : "Add restaurant"}</Button>} />
      {linkProblem && (
        <ErrorBox>
          The restaurant was created, but the request could not be marked as done ({linkProblem.error}).{" "}
          <Link className="underline" to={`/admin/requests?status=&id=${fromRequest}`}>Open the request</Link> ·{" "}
          <Link className="underline" to={`/admin/restaurants/${linkProblem.restaurantId}`}>Open the restaurant</Link>
        </ErrorBox>
      )}
      {adding && !linkProblem && (!fromRequest || request.data || request.error) && (
        <Card label="New restaurant" className="mb-6 p-5">
          {request.data && (
            <p className="mb-4 rounded-xl bg-primary-soft px-3 py-2 text-sm">
              From the request of <b>{request.data.name}</b> ({request.data.contact}). Check the details, then create it.
            </p>
          )}
          <RestaurantForm submitLabel="Create restaurant" prefill={prefill || undefined}
            onSave={async (d) => {
              const r = await createRestaurant(d);
              await queryClient.invalidateQueries({ queryKey: ["restaurants-all"] });
              if (request.data) {
                // Two separate services: restaurant-service made the restaurant, order-service keeps
                // the request. The browser links them; nothing couples the services.
                try {
                  await updatePartnerRequest(request.data.id, { status: "CREATED", restaurantId: r.id });
                  queryClient.invalidateQueries({ queryKey: ["partner-requests"] });
                } catch (e) {
                  setLinkProblem({ restaurantId: r.id, error: errorMessage(e) });
                  return;
                }
              }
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

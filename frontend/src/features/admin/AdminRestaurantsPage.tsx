import { cuisineLabel } from "../../lib/cuisine";
import { tr } from "../../i18n";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createRestaurant, listRestaurants, partnerRequest, setRestaurantActive, updatePartnerRequest } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { Restaurant } from "../../api/types";
import { Picture } from "../../components/Picture";
import { Button, Card, ErrorBox, Notice, PageHeader, Pill, Spinner } from "../../components/ui";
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
      <PageHeader title={tr("Restaurants")} actions={<Button variant={adding ? "secondary" : "primary"} onClick={() => setAdding((a) => !a)}>{adding ? tr("Close") : tr("Add restaurant")}</Button>} />
      {linkProblem && (
        <div className="mb-6"><ErrorBox>
          {tr("The restaurant was created, but the request could not be marked as done (")}{linkProblem.error}).{" "}
          <Link className="underline" to={`/admin/requests?status=&id=${fromRequest}`}>{tr("Open the request")}</Link> ·{" "}
          <Link className="underline" to={`/admin/restaurants/${linkProblem.restaurantId}`}>{tr("Open the restaurant")}</Link>
        </ErrorBox></div>
      )}
      {adding && !linkProblem && (!fromRequest || request.data || request.error) && (
        <Card label={tr("New restaurant")} className="enter card-pad mb-8">
          {request.data && (
            <Notice className="mb-6">
              {tr("From the request of")} <b>{request.data.name}</b> ({request.data.contact}{tr("). Check the details, then create it.")}
            </Notice>
          )}
          <RestaurantForm submitLabel={tr("Create restaurant")} prefill={prefill || undefined}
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
      {toggle.error && <div className="mb-4"><ErrorBox>{errorMessage(toggle.error)}</ErrorBox></div>}
      {list.isLoading && <Spinner />}
      <div className="grid gap-4 md:grid-cols-2 md:gap-6">
        {list.data?.map((r, i) => (
          <Card key={r.id} label={r.name} index={i} className="enter flex flex-wrap items-center gap-4 p-2 pr-4">
            <Picture src={r.imageUrl} text={r.name} className={`size-20 shrink-0 rounded-[var(--radius-media)] text-lg ${r.active ? "" : "opacity-55 grayscale"}`} />
            <div className="min-w-0 flex-1 py-2">
              <p className="h3 truncate">{r.name} <span className="text-sm font-normal tracking-normal text-muted">· {cuisineLabel(r.cuisine)}</span></p>
              <p className="mt-1 truncate text-sm text-muted">{r.address}</p>
              <div className="mt-2"><StatusLine r={r} /></div>
            </div>
            <div className="flex w-full gap-2 px-2 pb-2 sm:w-auto sm:p-0">
              <Link to={`/admin/restaurants/${r.id}`} className="btn btn-secondary btn-sm max-sm:flex-1">{tr("Edit")}</Link>
              <Button variant={r.active ? "danger" : "secondary"} size="sm" className="max-sm:flex-1"
                onClick={() => toggle.mutate({ id: r.id, active: !r.active })}>
                {r.active ? tr("Deactivate") : tr("Activate")}
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}

function StatusLine({ r }: { r: Restaurant }) {
  if (!r.active) return <Pill tone="danger">{tr("Hidden from customers")}</Pill>;
  return r.openNow ? <Pill tone="online">{openLabel(r)}</Pill> : <Pill>{openLabel(r)}</Pill>;
}

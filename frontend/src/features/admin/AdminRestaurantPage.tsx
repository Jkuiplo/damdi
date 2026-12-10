import { Link, useParams, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { getMenu } from "../../api/endpoints";
import { PageHeader } from "../../components/ui";
import { MenuEditor } from "../manage/MenuEditor";
import { RestaurantSettings } from "../manage/RestaurantSettings";

const TABS = [{ id: "details", label: "Restaurant" }, { id: "menu", label: "Menu" }] as const;

/** Admin: one restaurant, the same editors the owner has, plus a link to its history. */
export function AdminRestaurantPage() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "menu" ? "menu" : "details";
  const menu = useQuery({ queryKey: ["menu", id], queryFn: () => getMenu(id) });

  return (
    <div>
      <Link to="/admin/restaurants" className="link-quiet -mt-4 mb-4">
        <ArrowLeft className="size-4" aria-hidden /> All restaurants
      </Link>
      <PageHeader title={menu.data?.restaurant.name ?? "Restaurant"}
        actions={<Link to={`/admin/audit?source=restaurants&restaurantId=${id}`}
          className="btn btn-secondary btn-sm">History</Link>} />
      <div role="tablist" className="mb-8 flex gap-2">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setParams({ tab: t.id }, { replace: true })}
            className="chip font-semibold">
            {t.label}
          </button>
        ))}
      </div>
      {tab === "details" ? <RestaurantSettings restaurantId={id} /> : <MenuEditor restaurantId={id} />}
    </div>
  );
}

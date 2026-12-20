import { tr } from "../../i18n";
import { Link, useParams, useSearchParams } from "react-router";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { getMenu } from "../../api/endpoints";
import { PageHeader } from "../../components/ui";
import { MenuEditor } from "../manage/MenuEditor";
import { RestaurantSettings } from "../manage/RestaurantSettings";

const TABS = [{ id: "details", label: tr("Restaurant") }, { id: "menu", label: tr("Menu") }] as const;

/** Admin: one restaurant, the same editors the owner has, plus a link to its history. */
export function AdminRestaurantPage() {
  const { id = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const tab = params.get("tab") === "menu" ? "menu" : "details";
  const menu = useQuery({ queryKey: ["menu", id], queryFn: () => getMenu(id, true) });

  return (
    <div>
      <Link to="/admin/restaurants" className="link-quiet -mt-4 mb-4">
        <ArrowLeft className="size-4" aria-hidden /> {tr("All restaurants")}
      </Link>
      <PageHeader title={menu.data?.restaurant.name ?? tr("Restaurant")}
        actions={<Link to={`/admin/audit?source=restaurants&restaurantId=${id}`}
          className="btn btn-secondary btn-sm">{tr("History")}</Link>} />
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

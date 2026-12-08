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
      <Link to="/admin/restaurants" className="mb-3 inline-flex items-center gap-1 text-sm text-ink-muted hover:text-ink">
        <ArrowLeft className="size-4" /> All restaurants
      </Link>
      <PageHeader title={menu.data?.restaurant.name ?? "Restaurant"}
        actions={<Link to={`/admin/audit?source=restaurants&restaurantId=${id}`}
          className="rounded-xl border border-line bg-white px-4 py-2.5 text-sm font-semibold hover:bg-primary-soft">History</Link>} />
      <div role="tablist" className="mb-5 flex gap-1">
        {TABS.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setParams({ tab: t.id }, { replace: true })}
            className={`rounded-xl px-4 py-2 text-sm font-semibold ${tab === t.id ? "bg-primary-soft" : "text-ink-muted hover:bg-primary-soft/60"}`}>
            {t.label}
          </button>
        ))}
      </div>
      {tab === "details" ? <RestaurantSettings restaurantId={id} /> : <MenuEditor restaurantId={id} />}
    </div>
  );
}

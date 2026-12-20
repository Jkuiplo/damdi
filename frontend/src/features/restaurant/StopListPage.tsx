import { tr } from "../../i18n";
import { useQuery } from "@tanstack/react-query";
import { getMenu } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { Card, ErrorBox, PageHeader, Spinner, Switch } from "../../components/ui";
import { money } from "../../lib/format";
import { useToggleSoldOut } from "../manage/useToggleSoldOut";

/**
 * Staff: the stop list. One switch per dish; a sold-out dish stays on the menu but cannot be
 * ordered. The only menu change staff can make (restaurant-service enforces it).
 */
export function StopListPage() {
  const { user } = useAuth();
  const restaurantId = user!.restaurantId!;
  const menu = useQuery({ queryKey: ["menu", restaurantId], queryFn: () => getMenu(restaurantId, true) });
  const toggle = useToggleSoldOut(restaurantId);

  if (menu.isLoading) return <Spinner />;
  if (menu.error || !menu.data) return <ErrorBox>{errorMessage(menu.error)}</ErrorBox>;
  const categories = [...menu.data.categories].sort((a, b) => a.position - b.position);
  const soldOut = categories.flatMap((c) => c.items).filter((i) => !i.available).length;

  return (
    <div>
      <PageHeader title={tr("Stop list")} subtitle={soldOut === 0 ? tr("Everything is available.") : tr("{{v0}} sold out right now.", { v0: soldOut })} />
      {toggle.error && <div className="mb-4"><ErrorBox>{errorMessage(toggle.error)}</ErrorBox></div>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {categories.map((c) => (
          <Card key={c.id} label={tr("Category {{v0}}", { v0: c.name })} className="p-2">
            <h2 className="h3 px-4 pb-2 pt-4">{c.name}</h2>
            <ul>
              {c.items.map((item) => (
                <li key={item.id} className="row-hover grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 sm:grid-cols-[minmax(0,1fr)_auto_auto] rounded-[var(--radius-field)] px-4 py-1">
                  <span className={`min-w-0 [overflow-wrap:anywhere] ${item.available ? "" : "text-muted line-through"}`}>{item.name}</span>
                  <span className="num whitespace-nowrap text-sm text-muted">{money(item.priceMinor)}</span>
                  <Switch className="max-sm:col-span-2 max-sm:justify-self-end" checked={!item.available} onChange={() => toggle.mutate(item)} label={tr("{{v0}} sold out", { v0: item.name })}>
                    <span>{tr("Sold out")}</span>
                  </Switch>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}

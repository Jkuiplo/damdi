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
  const menu = useQuery({ queryKey: ["menu", restaurantId], queryFn: () => getMenu(restaurantId) });
  const toggle = useToggleSoldOut(restaurantId);

  if (menu.isLoading) return <Spinner />;
  if (menu.error || !menu.data) return <ErrorBox>{errorMessage(menu.error)}</ErrorBox>;
  const categories = [...menu.data.categories].sort((a, b) => a.position - b.position);
  const soldOut = categories.flatMap((c) => c.items).filter((i) => !i.available).length;

  return (
    <div>
      <PageHeader title="Stop list" subtitle={soldOut === 0 ? "Everything is available." : `${soldOut} sold out right now.`} />
      {toggle.error && <div className="mb-4"><ErrorBox>{errorMessage(toggle.error)}</ErrorBox></div>}
      <div className="grid items-start gap-6 lg:grid-cols-2">
        {categories.map((c) => (
          <Card key={c.id} label={`Category ${c.name}`} className="p-2">
            <h2 className="h3 px-4 pb-2 pt-4">{c.name}</h2>
            <ul>
              {c.items.map((item) => (
                <li key={item.id} className="row-hover flex items-center gap-4 rounded-[var(--radius-field)] px-4 py-1">
                  <span className={`min-w-0 flex-1 ${item.available ? "" : "text-muted line-through"}`}>{item.name}</span>
                  <span className="num text-sm text-muted">{money(item.priceMinor)}</span>
                  <Switch checked={!item.available} onChange={() => toggle.mutate(item)} label={`${item.name} sold out`}>
                    <span className="w-16">Sold out</span>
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

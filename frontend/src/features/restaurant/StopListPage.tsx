import { useQuery } from "@tanstack/react-query";
import { getMenu } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { useAuth } from "../../auth/AuthContext";
import { Card, ErrorBox, PageHeader, Spinner } from "../../components/ui";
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
      {toggle.error && <div className="mb-3"><ErrorBox>{errorMessage(toggle.error)}</ErrorBox></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        {categories.map((c) => (
          <Card key={c.id} label={`Category ${c.name}`} className="p-4">
            <h2 className="mb-2 font-bold">{c.name}</h2>
            <ul className="divide-y divide-line">
              {c.items.map((item) => (
                <li key={item.id} className="flex items-center gap-3 py-2">
                  <span className={`flex-1 ${item.available ? "" : "text-ink-muted line-through"}`}>{item.name}</span>
                  <span className="text-sm text-ink-muted">{money(item.priceMinor)}</span>
                  <label className="flex items-center gap-2 text-sm font-medium">
                    <input type="checkbox" className="size-4" checked={!item.available} 
                      onChange={() => toggle.mutate(item)} aria-label={`${item.name} sold out`} />
                    Sold out
                  </label>
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </div>
  );
}

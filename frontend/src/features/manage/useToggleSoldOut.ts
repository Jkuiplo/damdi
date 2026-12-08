import { useMutation, useQueryClient } from "@tanstack/react-query";
import { setItemAvailable } from "../../api/endpoints";
import type { Menu, MenuItem } from "../../api/types";

/**
 * Sold out / back in stock, for the menu editor and the staff stop list. The switch moves at
 * once (the cached menu is updated before the server answers) and moves back if the call fails.
 */
export function useToggleSoldOut(restaurantId: string) {
  const queryClient = useQueryClient();
  const key = ["menu", restaurantId];
  return useMutation({
    mutationFn: (item: MenuItem) => setItemAvailable(restaurantId, item.id, !item.available),
    onMutate: async (item) => {
      await queryClient.cancelQueries({ queryKey: key });
      const before = queryClient.getQueryData<Menu>(key);
      queryClient.setQueryData<Menu>(key, (menu) => menu && {
        ...menu,
        categories: menu.categories.map((c) => ({
          ...c, items: c.items.map((i) => (i.id === item.id ? { ...i, available: !i.available } : i)),
        })),
      });
      return { before };
    },
    onError: (_error, _item, context) => queryClient.setQueryData(key, context?.before),
    onSettled: () => queryClient.invalidateQueries({ queryKey: key }),
  });
}

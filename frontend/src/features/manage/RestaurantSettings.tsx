import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getMenu, updateRestaurant } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { Card, ErrorBox, Spinner } from "../../components/ui";
import { ImagePicker } from "./ImagePicker";
import { OpeningHoursEditor } from "./OpeningHoursEditor";
import { PauseSwitch } from "./PauseSwitch";
import { RestaurantForm } from "./RestaurantForm";

/** Pause switch, details and opening hours of one restaurant: the owner's page and the admin's tab. */
export function RestaurantSettings({ restaurantId }: { restaurantId: string }) {
  const queryClient = useQueryClient();
  const menu = useQuery({ queryKey: ["menu", restaurantId], queryFn: () => getMenu(restaurantId) });
  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["menu", restaurantId] });
    queryClient.invalidateQueries({ queryKey: ["restaurants-all"] });
  };

  if (menu.isLoading) return <Spinner />;
  if (menu.error || !menu.data) return <ErrorBox>{errorMessage(menu.error)}</ErrorBox>;
  const restaurant = menu.data.restaurant;
  return (
    <div>
      <PauseSwitch restaurant={restaurant} onChanged={refresh} />
      <div className="grid gap-6">
        <Card label="Picture" className="p-5">
          <h2 className="mb-4 text-lg font-bold">Picture</h2>
          <ImagePicker restaurantId={restaurant.id} target="RESTAURANT" targetId={restaurant.id} name={restaurant.name}
            imageUrl={restaurant.imageUrl} onChanged={refresh} />
        </Card>
        <Card label="Details" className="p-5">
          <h2 className="mb-4 text-lg font-bold">Details</h2>
          <RestaurantForm key={restaurant.id} initial={restaurant} submitLabel="Save details"
            onSave={(d) => updateRestaurant(restaurant.id, d)} onSaved={refresh} />
        </Card>
        <Card label="Opening hours" className="p-5">
          <h2 className="mb-4 text-lg font-bold">Opening hours</h2>
          <OpeningHoursEditor key={restaurant.id} restaurant={restaurant} onSaved={refresh} />
        </Card>
      </div>
    </div>
  );
}

import { tr } from "../../i18n";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { getMenu, updateRestaurant } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { Card, CardTitle, ErrorBox, Spinner } from "../../components/ui";
import { ImagePicker } from "./ImagePicker";
import { OpeningHoursEditor } from "./OpeningHoursEditor";
import { PauseSwitch } from "./PauseSwitch";
import { RestaurantForm } from "./RestaurantForm";

/** Pause switch, details and opening hours of one restaurant: the owner's page and the admin's tab. */
export function RestaurantSettings({ restaurantId }: { restaurantId: string }) {
  const queryClient = useQueryClient();
  const menu = useQuery({ queryKey: ["menu", restaurantId], queryFn: () => getMenu(restaurantId, true) });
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
        <Card label={tr("Picture")} className="card-pad">
          <CardTitle className="mb-4">{tr("Picture")}</CardTitle>
          <ImagePicker restaurantId={restaurant.id} target="RESTAURANT" targetId={restaurant.id} name={restaurant.name}
            imageUrl={restaurant.imageUrl} onChanged={refresh} />
        </Card>
        <Card label={tr("Details")} className="card-pad">
          <CardTitle className="mb-6">{tr("Details")}</CardTitle>
          <RestaurantForm key={restaurant.id} initial={restaurant} submitLabel={tr("Save details")}
            onSave={(d) => updateRestaurant(restaurant.id, d)} onSaved={refresh} />
        </Card>
        <Card label={tr("Opening hours")} className="card-pad">
          <CardTitle className="mb-6">{tr("Opening hours")}</CardTitle>
          <OpeningHoursEditor key={restaurant.id} restaurant={restaurant} onSaved={refresh} />
        </Card>
      </div>
    </div>
  );
}

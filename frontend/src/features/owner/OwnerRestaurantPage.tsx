import { RestaurantTeam } from "./RestaurantTeam";
import { tr } from "../../i18n";
import { useAuth } from "../../auth/AuthContext";
import { PageHeader } from "../../components/ui";
import { RestaurantSettings } from "../manage/RestaurantSettings";

/** Owner: their own restaurant's pause switch, details and hours (the backend scopes it too). */
export function OwnerRestaurantPage() {
  const { user } = useAuth();
  return (
    <div>
      <PageHeader actions={<RestaurantTeam restaurantId={user!.restaurantId!} />} title={tr("Restaurant")} subtitle={tr("What customers see about your restaurant, and when you take orders")} />
      <RestaurantSettings restaurantId={user!.restaurantId!} />
    </div>
  );
}

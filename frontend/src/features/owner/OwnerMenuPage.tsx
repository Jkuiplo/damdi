import { tr } from "../../i18n";
import { useAuth } from "../../auth/AuthContext";
import { PageHeader } from "../../components/ui";
import { MenuEditor } from "../manage/MenuEditor";

export function OwnerMenuPage() {
  const { user } = useAuth();
  return (
    <div>
      <PageHeader title={tr("Menu")} subtitle={tr("Changes show up for customers at once. Placed orders keep their prices.")} />
      <MenuEditor restaurantId={user!.restaurantId!} />
    </div>
  );
}

import { useQuery } from "@tanstack/react-query";
import { courierMe } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import { ErrorBox, PageHeader, Spinner } from "../../components/ui";
import { tr } from "../../i18n";
import { CourierStats } from "./CourierStats";

/** The courier's own earnings and deliveries. */
export function CourierStatsPage() {
  const me = useQuery({ queryKey: ["courier-me"], queryFn: courierMe, refetchInterval: 15_000 });
  if (me.isLoading) return <Spinner />;
  if (me.error) return <ErrorBox>{errorMessage(me.error)}</ErrorBox>;
  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={tr("My statistics")} />
      <CourierStats courierId={me.data!.id} />
    </div>
  );
}

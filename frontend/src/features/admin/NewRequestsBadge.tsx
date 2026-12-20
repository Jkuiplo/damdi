import { tr } from "../../i18n";
import { useQuery } from "@tanstack/react-query";
import { partnerRequests } from "../../api/endpoints";

/** Number of NEW partner requests, next to "Requests" in the admin nav. */
export function NewRequestsBadge() {
  const { data } = useQuery({
    queryKey: ["partner-requests", "badge"],
    queryFn: () => partnerRequests("NEW", 0),
    refetchInterval: 30_000,
  });
  const n = data?.counts.NEW ?? 0;
  if (n === 0) return null;
  return <span className="count-badge" aria-label={tr("{{v0}} new", { v0: n })}>{n}</span>;
}

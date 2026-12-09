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
  return <span className="rounded-full bg-accent px-1.5 text-xs font-bold text-white" aria-label={`${n} new`}>{n}</span>;
}

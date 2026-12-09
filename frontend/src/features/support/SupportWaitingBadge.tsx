import { useQuery } from "@tanstack/react-query";
import { supportWaiting } from "../../api/endpoints";

/** Conversations waiting for an operator, next to "Support" in the admin nav. */
export function SupportWaitingBadge() {
  const { data } = useQuery({ queryKey: ["support", "waiting"], queryFn: supportWaiting, refetchInterval: 20_000 });
  const n = data?.waiting ?? 0;
  if (n === 0) return null;
  return <span className="rounded-full bg-accent px-1.5 text-xs font-bold text-white" aria-label={`${n} waiting`}>{n}</span>;
}

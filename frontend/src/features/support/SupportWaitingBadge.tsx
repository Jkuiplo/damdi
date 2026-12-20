import { tr } from "../../i18n";
import { useQuery } from "@tanstack/react-query";
import { supportWaiting } from "../../api/endpoints";

/** Conversations waiting for an operator, next to "Support" in the admin nav. */
export function SupportWaitingBadge() {
  const { data } = useQuery({ queryKey: ["support", "waiting"], queryFn: supportWaiting, refetchInterval: 20_000 });
  const n = data?.waiting ?? 0;
  if (n === 0) return null;
  return <span className="count-badge" aria-label={tr("{{v0}} waiting", { v0: n })}>{n}</span>;
}

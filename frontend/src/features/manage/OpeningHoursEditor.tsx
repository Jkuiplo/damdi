import { tr } from "../../i18n";
import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { setOpeningHours } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { OpeningHours, Restaurant } from "../../api/types";
import { Button, ErrorBox, Input, Segmented } from "../../components/ui";
import { DAY_NAMES } from "../../lib/openingHours";
import { runtimeConfig } from "../../lib/runtimeConfig";

type Row = { open: boolean; opens: string; closes: string };

/**
 * The week, one row per day. "Always open" = no fixed hours. A closing time earlier than the
 * opening time means "past midnight" (18:00–02:00); 00:00–00:00 is the whole day.
 */
export function OpeningHoursEditor({ restaurant, onSaved }: { restaurant: Restaurant; onSaved: (r: Restaurant) => void }) {
  const [alwaysOpen, setAlwaysOpen] = useState(restaurant.openingHours.length === 0);
  const [rows, setRows] = useState<Row[]>(() => DAY_NAMES.map((_, i) => {
    const h = restaurant.openingHours.find((x) => x.day === i + 1);
    return h ? { open: true, opens: h.opens, closes: h.closes } : { open: restaurant.openingHours.length === 0, opens: "10:00", closes: "22:00" };
  }));
  const [problem, setProblem] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const change = (i: number, row: Partial<Row>) => {
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...row } : r)));
    setSaved(false);
  };

  const save = useMutation({
    mutationFn: (days: OpeningHours[]) => setOpeningHours(restaurant.id, days),
    onSuccess: (r) => { setSaved(true); onSaved(r); },
  });
  const submit = () => {
    if (alwaysOpen) { setProblem(null); save.mutate([]); return; }
    const days = rows.flatMap((r, i) => (r.open ? [{ day: i + 1, opens: r.opens, closes: r.closes }] : []));
    if (days.length === 0) {
      // an empty week would mean "always open" on the server: the opposite of what was meant
      setProblem(tr("Choose at least one open day. To close for a while, use the pause switch instead."));
      return;
    }
    setProblem(null);
    save.mutate(days);
  };

  return (
    <div>
      <fieldset className="mb-6">
        <legend className="sr-only">{tr("Opening hours")}</legend>
        <Segmented label={tr("Opening hours mode")}>
          <button type="button" aria-pressed={alwaysOpen}
            onClick={() => { setAlwaysOpen(true); setSaved(false); }}>{tr("Always open")}</button>
          <button type="button" aria-pressed={!alwaysOpen}
            onClick={() => { setAlwaysOpen(false); setSaved(false); }}>{tr("Fixed hours")}</button>
        </Segmented>
      </fieldset>
      {!alwaysOpen && (
        <ul className="mb-4 divide-y divide-line-soft">
          {rows.map((r, i) => (
            <li key={DAY_NAMES[i]} aria-label={DAY_NAMES[i]}
              className="grid grid-cols-[48px_1fr] items-center gap-x-4 gap-y-2 py-3 sm:grid-cols-[48px_96px_auto_auto_auto_1fr]">
              <span className="font-semibold">{DAY_NAMES[i]}</span>
              <label className="switch-label">
                <input type="checkbox" role="switch" className="switch" checked={r.open} onChange={(e) => change(i, { open: e.target.checked })} /> {tr("Open")}
              </label>
              <span className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-3">
                <Input type="time" aria-label={tr("{{v0}} opens", { v0: DAY_NAMES[i] })} disabled={!r.open} value={r.opens} required
                  onChange={(e) => change(i, { opens: e.target.value })} className="num w-32" />
                <span className="text-muted">{tr("to")}</span>
                <Input type="time" aria-label={tr("{{v0}} closes", { v0: DAY_NAMES[i] })} disabled={!r.open} value={r.closes} required
                  onChange={(e) => change(i, { closes: e.target.value })} className="num w-32" />
              </span>
              <span className="col-span-2 text-[13px] text-muted sm:col-span-1">
                {r.open && r.closes <= r.opens && (r.closes === "00:00" && r.opens === "00:00" ? tr("whole day") : tr("until the next morning"))}
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className="mb-4 text-[13px] text-muted">{tr("Times are")} {runtimeConfig().city} {tr("local time.")}</p>
      {problem && <div className="mb-4"><ErrorBox>{problem}</ErrorBox></div>}
      {save.error && <div className="mb-4"><ErrorBox>{errorMessage(save.error)}</ErrorBox></div>}
      <div className="flex items-center gap-4">
        <Button onClick={submit} loading={save.isPending}>{tr("Save hours")}</Button>
        {saved && <span role="status" className="text-sm font-semibold text-ink">{tr("Saved.")}</span>}
      </div>
    </div>
  );
}

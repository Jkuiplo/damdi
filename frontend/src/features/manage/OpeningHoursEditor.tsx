import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { setOpeningHours } from "../../api/endpoints";
import { errorMessage } from "../../api/client";
import type { OpeningHours, Restaurant } from "../../api/types";
import { Button, ErrorBox, Input } from "../../components/ui";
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
      setProblem("Choose at least one open day. To close for a while, use the pause switch instead.");
      return;
    }
    setProblem(null);
    save.mutate(days);
  };

  return (
    <div>
      <fieldset className="mb-4 flex flex-wrap gap-4 text-sm">
        <legend className="sr-only">Opening hours</legend>
        <label className="flex items-center gap-2">
          <input type="radio" name="hours-mode" checked={alwaysOpen} onChange={() => { setAlwaysOpen(true); setSaved(false); }} />
          Always open
        </label>
        <label className="flex items-center gap-2">
          <input type="radio" name="hours-mode" checked={!alwaysOpen} onChange={() => { setAlwaysOpen(false); setSaved(false); }} />
          Fixed hours
        </label>
      </fieldset>
      {!alwaysOpen && (
        <table className="mb-3 text-sm">
          <tbody>
            {rows.map((r, i) => (
              <tr key={DAY_NAMES[i]} aria-label={DAY_NAMES[i]}>
                <th scope="row" className="w-14 py-1 pr-3 text-left font-semibold">{DAY_NAMES[i]}</th>
                <td className="py-1 pr-3">
                  <label className="flex items-center gap-2">
                    <input type="checkbox" checked={r.open} onChange={(e) => change(i, { open: e.target.checked })} /> Open
                  </label>
                </td>
                <td className="py-1 pr-2">
                  <Input type="time" aria-label={`${DAY_NAMES[i]} opens`} disabled={!r.open} value={r.opens} required
                    onChange={(e) => change(i, { opens: e.target.value })} className="w-32" />
                </td>
                <td className="py-1 pr-2 text-ink-muted">to</td>
                <td className="py-1 pr-2">
                  <Input type="time" aria-label={`${DAY_NAMES[i]} closes`} disabled={!r.open} value={r.closes} required
                    onChange={(e) => change(i, { closes: e.target.value })} className="w-32" />
                </td>
                <td className="py-1 text-xs text-ink-muted">
                  {r.open && r.closes <= r.opens && (r.closes === "00:00" && r.opens === "00:00" ? "whole day" : "until the next morning")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className="mb-3 text-xs text-ink-muted">Times are {runtimeConfig().city} local time.</p>
      {problem && <div className="mb-3"><ErrorBox>{problem}</ErrorBox></div>}
      {save.error && <div className="mb-3"><ErrorBox>{errorMessage(save.error)}</ErrorBox></div>}
      <div className="flex items-center gap-3">
        <Button onClick={submit} loading={save.isPending}>Save hours</Button>
        {saved && <span role="status" className="text-sm text-primary-dark">Saved.</span>}
      </div>
    </div>
  );
}

// Dashboard building blocks. Rules followed (see the dataviz notes in docs/architecture.md):
// - one measure per chart, never two y-axes (revenue and order count are separate charts)
// - single series in the brand teal; no legend needed (the title names the series)
// - teal is below 3:1 contrast on white, so every chart has a table view and a hover tooltip
// - thin marks, 4px rounded data ends, recessive grid, values in text colors (not series color)
import { useState, type ReactNode } from "react";
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Card } from "./ui";

const SERIES = "#1FB5A3";
const GRID = "#CFE8E4";
const AXIS_TEXT = "#5b6776";

export function KpiTile({ label, value, hint }: { label: string; value: string; hint?: ReactNode }) {
  return (
    <Card className="p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-ink-muted">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums sm:text-3xl">{value}</p>
      {hint && <p className="mt-1 text-xs text-ink-muted">{hint}</p>}
    </Card>
  );
}

/** Card with a title and a Chart / Table switch (the table is the accessible view of the same data). */
export function ChartCard<T>({ title, subtitle, rows, columns, children }: {
  title: string;
  subtitle?: string;
  rows: T[];
  columns: { header: string; cell: (row: T) => ReactNode; align?: "right" }[];
  children: ReactNode;
}) {
  const [asTable, setAsTable] = useState(false);
  return (
    <Card className="p-4">
      <div className="mb-3 flex items-start justify-between gap-2">
        <div>
          <h3 className="font-bold">{title}</h3>
          {subtitle && <p className="text-xs text-ink-muted">{subtitle}</p>}
        </div>
        <div className="flex rounded-lg bg-bg p-0.5 text-xs font-semibold" role="group" aria-label={`${title} view`}>
          {["Chart", "Table"].map((v) => (
            <button key={v} onClick={() => setAsTable(v === "Table")} aria-pressed={asTable === (v === "Table")}
              className={`rounded-md px-2.5 py-1 ${asTable === (v === "Table") ? "bg-white shadow-sm" : "text-ink-muted"}`}>
              {v}
            </button>
          ))}
        </div>
      </div>
      {asTable ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-white text-left text-xs text-ink-muted">
              <tr>{columns.map((c) => <th key={c.header} className={`py-1.5 pr-3 font-semibold ${c.align === "right" ? "text-right" : ""}`}>{c.header}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((r, i) => (
                <tr key={i}>{columns.map((c) => <td key={c.header} className={`py-1.5 pr-3 tabular-nums ${c.align === "right" ? "text-right" : ""}`}>{c.cell(r)}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : children}
    </Card>
  );
}

function ChartTooltip({ active, payload, label, format, labelFormat }: {
  active?: boolean;
  payload?: { value: number }[];
  label?: string;
  format: (v: number) => string;
  labelFormat: (l: string) => string;
}) {
  if (!active || !payload?.length || label == null) return null;
  return (
    <div className="rounded-lg border border-line bg-white px-3 py-2 text-xs shadow-md">
      <p className="text-ink-muted">{labelFormat(label)}</p>
      <p className="text-sm font-bold text-ink">{format(payload[0].value)}</p>
    </div>
  );
}

interface SeriesChartProps<T> {
  data: T[];
  x: string; // field name of the category (day)
  y: string; // field name of the value
  format: (v: number) => string;
  tickFormat: (x: string) => string;
  axisFormat?: (v: number) => string;
}

/** One value per day -> columns (revenue, order counts). */
export function DailyBars<T>({ data, x, y, format, tickFormat, axisFormat = format }: SeriesChartProps<T>) {
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={GRID} strokeDasharray="0" />
          <XAxis dataKey={x} tickFormatter={tickFormat} tick={{ fontSize: 11, fill: AXIS_TEXT }} tickLine={false}
            axisLine={{ stroke: GRID }} minTickGap={16} />
          <YAxis allowDecimals={false} tickFormatter={axisFormat} tick={{ fontSize: 11, fill: AXIS_TEXT }} tickLine={false} axisLine={false} width={64} />
          <Tooltip cursor={{ fill: "rgba(31,181,163,0.10)" }}
            content={<ChartTooltip format={format} labelFormat={tickFormat} />} />
          <Bar dataKey={y} fill={SERIES} radius={[4, 4, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ranked horizontal bars (largest first), one hue, value printed beside each bar. */
export function RankedBars({ rows }: { rows: { label: string; value: number; display: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${r.display}`}>
          <div className="mb-1 flex justify-between gap-2 text-sm">
            <span className="truncate">{r.label}</span>
            <span className="shrink-0 font-semibold tabular-nums">{r.display}</span>
          </div>
          <div className="h-2.5 rounded-full bg-bg">
            <div className="h-full rounded-full bg-primary" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Date-range presets, in one row above the charts. Returns ISO dates [from, to]. */
export function RangePicker({ days, onChange }: { days: number; onChange: (d: number) => void }) {
  return (
    <div className="flex rounded-xl bg-white p-1 ring-1 ring-line" role="group" aria-label="Date range">
      {[7, 30, 90].map((d) => (
        <button key={d} onClick={() => onChange(d)} aria-pressed={days === d}
          className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${days === d ? "bg-primary text-ink" : "text-ink-muted hover:text-ink"}`}>
          {d} days
        </button>
      ))}
    </div>
  );
}

export function rangeFor(days: number): [string, string] {
  const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const to = new Date();
  const from = new Date();
  from.setDate(to.getDate() - (days - 1));
  return [iso(from), iso(to)];
}

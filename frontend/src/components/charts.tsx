import { runtimeConfig } from "../lib/runtimeConfig";
import { tr } from "../i18n";
// Dashboard building blocks. Rules followed (see the dataviz notes in docs/architecture.md):
// - one measure per chart, never two y-axes (revenue and order count are separate charts)
// - single series in the action color; no legend needed (the title names the series)
// - every chart also has a table view and a hover tooltip
// - thin marks, 4px rounded data ends, recessive grid, values in text colors (not series color)
import { useState, type ReactNode } from "react";
import {
  Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { token } from "../lib/tokens";
import { Card, Segmented } from "./ui";

// chart libraries need real color strings: read them from the tokens once per render
const colors = () => ({ series: token("action"), grid: token("line-soft"), axis: token("muted"), cursor: token("action-tint") });

/** A big number with an uppercase label above it. tone "danger" when the number is bad news. */
export function KpiTile({ label, value, hint, tone }: { label: string; value: string; hint?: ReactNode; tone?: "danger" }) {
  return (
    <Card className="p-4 sm:p-6">
      <p className="eyebrow">{label}</p>
      <p className={`num mt-2 text-2xl font-bold leading-tight tracking-[-0.03em] min-[420px]:text-[28px] md:text-[32px] xl:text-[40px] xl:leading-none ${tone === "danger" ? "text-danger" : ""}`}>{value}</p>
      {hint && <p className="mt-3 text-[13px] leading-snug text-muted">{hint}</p>}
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
    <Card className="card-pad">
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h3 className="h3">{title}</h3>
          {subtitle && <p className="mt-1 text-[13px] text-muted">{subtitle}</p>}
        </div>
        <Segmented label={tr("{{v0}} view", { v0: title })}>
          {[tr("Chart"), tr("Table")].map((v) => (
            <button key={v} type="button" onClick={() => setAsTable(v === tr("Table"))} aria-pressed={asTable === (v === tr("Table"))}>
              {v}
            </button>
          ))}
        </Segmented>
      </div>
      {asTable ? (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-sm">
            <thead className="sticky top-0 bg-surface text-left">
              <tr>{columns.map((c) => <th key={c.header} className={`eyebrow py-2 pr-4 ${c.align === "right" ? "text-right" : ""}`}>{c.header}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-line-soft">
              {rows.map((r, i) => (
                <tr key={i} className="row-hover">{columns.map((c) => <td key={c.header} className={`num py-2 pr-4 ${c.align === "right" ? "text-right" : ""}`}>{c.cell(r)}</td>)}</tr>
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
    <div className="rounded-[12px] border border-line-soft bg-surface px-3 py-2 text-xs shadow-[var(--shadow-hover)]">
      <p className="text-muted">{labelFormat(label)}</p>
      <p className="num text-sm font-bold text-ink">{format(payload[0].value)}</p>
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
  const c = colors();
  return (
    <div className="h-64">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 4 }} barCategoryGap={2}>
          <CartesianGrid vertical={false} stroke={c.grid} strokeDasharray="0" />
          <XAxis dataKey={x} tickFormatter={tickFormat} tick={{ fontSize: 12, fill: c.axis }} tickLine={false}
            axisLine={{ stroke: c.grid }} minTickGap={16} />
          <YAxis allowDecimals={false} tickFormatter={axisFormat} tick={{ fontSize: 12, fill: c.axis }} tickLine={false} axisLine={false} width={64} />
          <Tooltip cursor={{ fill: c.cursor, fillOpacity: 0.6 }}
            content={<ChartTooltip format={format} labelFormat={tickFormat} />} />
          <Bar dataKey={y} fill={c.series} radius={[6, 6, 0, 0]} maxBarSize={28} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Ranked horizontal bars (largest first), one hue, value printed beside each bar. */
export function RankedBars({ rows }: { rows: { label: string; value: number; display: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-4">
      {rows.map((r) => (
        <li key={r.label} title={`${r.label}: ${r.display}`}>
          <div className="mb-2 flex justify-between gap-2 text-sm">
            <span className="truncate">{r.label}</span>
            <span className="num shrink-0 font-semibold">{r.display}</span>
          </div>
          <div className="h-2 rounded-full bg-line-soft">
            <div className="h-full rounded-full bg-action transition-[width] duration-500" style={{ width: `${(r.value / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Date-range presets, in one row above the charts. Returns ISO dates [from, to]. */
export function RangePicker({ days, onChange }: { days: number; onChange: (d: number) => void }) {
  return (
    <Segmented label={tr("Date range")}>
      {[7, 30, 90].map((d) => (
        <button key={d} type="button" onClick={() => onChange(d)} aria-pressed={days === d}>
          {d} {tr("days")}
        </button>
      ))}
    </Segmented>
  );
}

export function rangeFor(days: number): [string, string] {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: runtimeConfig().timezone, year: "numeric", month: "2-digit", day: "2-digit",
  }).format(new Date());
  const from = new Date(today);
  from.setUTCDate(from.getUTCDate() - days + 1);
  return [from.toISOString().slice(0, 10), today];
}

import { tr } from "../i18n";
// Small design-system building blocks. Everything else is composed from these.
// Styles live in index.css (.btn, .chip, .field...) and read the tokens in styles/tokens.css.
import {
  Children, cloneElement, forwardRef, isValidElement, useId, useRef,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { ChevronDown, CircleAlert, LoaderCircle, Minus, Plus } from "lucide-react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "ink";
type Size = "sm" | "md" | "lg";

/**
 * Pill button. primary = the action, secondary = white with a line, ghost = no box until hover,
 * danger = ghost in red. While loading, a spinner covers the label; the width stays the same.
 */
export const Button = forwardRef<HTMLButtonElement, ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: Variant; size?: Size; loading?: boolean;
}>(function Button({ variant = "primary", size = "md", loading, className = "", children, disabled, ...rest }, ref) {
  const sizeClass = size === "sm" ? "btn-sm" : size === "lg" ? "btn-lg" : "";
  return (
    <button
      ref={ref}
      className={`btn btn-${variant} ${sizeClass} ${className}`}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      {...rest}
    >
      <span className="btn-label inline-flex items-center justify-center gap-2">{children}</span>
      {loading && <span className="btn-spinner" aria-hidden><LoaderCircle className="size-5 animate-spin" /></span>}
    </button>
  );
});

/** Round icon-only button. The label is both its accessible name and its tooltip. */
export function IconButton({ label, children, tone = "default", className = "", tooltipSide, ...rest }:
  Omit<ButtonHTMLAttributes<HTMLButtonElement>, "aria-label"> & {
    label: string; tone?: "default" | "danger"; tooltipSide?: "top" | "bottom";
  }) {
  return (
    <button type="button" aria-label={label} data-tooltip={label} data-tooltip-side={tooltipSide}
      className={`icon-btn ${tone === "danger" ? "icon-btn-danger" : ""} ${className}`} {...rest}>
      {children}
    </button>
  );
}

/** A white box. With a label it becomes a named <article> (screen readers and tests can find it by name). */
export function Card({ className = "", label, children, index }: { className?: string; label?: string; children: ReactNode; index?: number }) {
  const cls = `card ${className}`;
  // index: position in a list, used by .enter for the staggered entrance
  const style = index === undefined ? undefined : ({ "--i": index } as React.CSSProperties);
  return label
    ? <article aria-label={label} className={cls} style={style}>{children}</article>
    : <div className={cls} style={style}>{children}</div>;
}

/** Section title inside a card. */
export function CardTitle({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <h2 className={`h3 ${className}`}>{children}</h2>;
}

/**
 * A labelled form control. The hint (or the error) is linked with aria-describedby, so screen
 * readers read it as a description; the field's name stays just the label.
 */
export function Field({ label, children, hint, error }: { label: string; children: ReactNode; hint?: string; error?: string }) {
  const hintId = useId();
  const note = error ?? hint;
  const control = isValidElement<{ "aria-describedby"?: string; "aria-invalid"?: boolean }>(children)
    ? cloneElement(children, {
        ...(note ? { "aria-describedby": hintId } : {}),
        ...(error ? { "aria-invalid": true } : {}),
      })
    : children;
  return (
    <div>
      <label className="block">
        <span className="mb-2 block text-[13px] font-semibold leading-tight text-ink">{label}</span>
        {control}
      </label>
      {note && (
        <span id={hintId} className={`mt-2 block text-[13px] leading-snug ${error ? "font-medium text-danger" : "text-muted"}`}>
          {note}
        </span>
      )}
    </div>
  );
}

export function Input({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  if (props.type === "number") return <NumberInput className={className} {...props} />;
  return <input {...props} className={`field ${className}`} />;
}

/** Number field with − / + inside (the browser's own spinners are hidden). */
function NumberInput({ className = "", ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const ref = useRef<HTMLInputElement>(null);
  // stepUp/stepDown respect min, max and step; the input event makes React see the change
  const step = (up: boolean) => {
    const el = ref.current;
    if (!el || el.disabled) return;
    try { if (up) el.stepUp(); else el.stepDown(); } catch { return; }
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };
  return (
    <span className={`relative block ${className}`}>
      <input ref={ref} {...props} className="field pr-20" />
      <span className="absolute inset-y-0 right-1 flex items-center">
        <button type="button" tabIndex={-1} className="field-step" aria-label={tr("Decrease value")} disabled={props.disabled}
          onClick={() => step(false)}><Minus className="size-4" aria-hidden /></button>
        <button type="button" tabIndex={-1} className="field-step" aria-label={tr("Increase value")} disabled={props.disabled}
          onClick={() => step(true)}><Plus className="size-4" aria-hidden /></button>
      </span>
    </span>
  );
}

/** Native select (keyboard and phone pickers keep working) with our own arrow. */
export function Select({ className = "", ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className={`relative block ${className}`}>
      <select {...props} className="field" />
      <ChevronDown aria-hidden className="pointer-events-none absolute right-4 top-1/2 size-4 -translate-y-1/2 text-muted" />
    </span>
  );
}

export function Textarea({ className = "", ...props }: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return <textarea {...props} className={`field ${className}`} />;
}

/** On/off switch: a real checkbox (role="switch"), so labels, keyboard and tests work as before. */
export function Switch({ label, children, className = "", ...rest }:
  Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { label?: string; children?: ReactNode }) {
  return (
    <label className={`switch-label ${className}`}>
      <input type="checkbox" role="switch" className="switch" aria-label={label} {...rest} />
      {children}
    </label>
  );
}

/** Filter or tab chip: white with a line; selected = ink. */
export function Chip({ selected, count, className = "", children, ...rest }:
  ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean; count?: ReactNode }) {
  return (
    <button type="button" className={`chip ${selected ? "is-active" : ""} ${className}`} {...rest}>
      {children}
      {count != null && <span className="chip-count">{count}</span>}
    </button>
  );
}

/** A few mutually exclusive buttons in one pill (Chart / Table, 7 / 30 / 90 days). */
export function Segmented({ label, children, className = "" }: { label: string; children: ReactNode; className?: string }) {
  return <div role="group" aria-label={label} className={`segmented ${className}`}>{children}</div>;
}

export function Spinner({ label = tr("Loading") }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-12 text-muted" role="status">
      <LoaderCircle className="size-5 animate-spin" aria-hidden /> {label}…
    </div>
  );
}

/** Nothing to show: a quiet icon and a line of text. */
export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-6 py-12 text-center">
      {icon && (
        <div className="mb-2 flex size-12 items-center justify-center rounded-full bg-surface text-muted shadow-sm [&>svg]:size-5" aria-hidden>
          {icon}
        </div>
      )}
      <p className="font-semibold">{title}</p>
      {children && <div className="text-sm text-muted">{children}</div>}
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="flex items-start gap-2 rounded-[var(--radius-field)] bg-danger-tint px-4 py-3 text-sm font-medium text-danger-hover">
      <CircleAlert className="mt-px size-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** A neutral information line (closed restaurant, other cart...). Never colored for decoration. */
export function Notice({ children, icon, role, className = "", tone = "neutral" }: {
  children: ReactNode; icon?: ReactNode; role?: "status" | "alert"; className?: string; tone?: "neutral" | "ink" | "action";
}) {
  const tones = {
    neutral: "bg-surface border border-line text-ink",
    ink: "bg-ink text-on-dark",
    action: "bg-action-tint text-ink",
  };
  return (
    <div role={role} className={`flex items-start gap-3 rounded-[var(--radius-field)] px-4 py-3 text-sm ${tones[tone]} ${className}`}>
      {icon && <span className="mt-px shrink-0 [&>svg]:size-4" aria-hidden>{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div className="min-w-0">
        <h1 className="h1">{title}</h1>
        {subtitle && <div className="mt-3 text-[15px] text-muted">{subtitle}</div>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/** Small pill for a state ("Blocked", "Waiting"...). Text always says it; color only supports it. */
export function Pill({ children, tone = "neutral", title }: {
  children: ReactNode; tone?: "neutral" | "ink" | "action" | "tint" | "danger" | "online"; title?: string;
}) {
  const tones = {
    neutral: "bg-surface-2 text-ink ring-1 ring-inset ring-line",
    ink: "bg-ink text-on-dark",
    action: "bg-action text-on-dark",
    tint: "bg-action-tint text-ink",
    danger: "bg-danger-tint text-danger-hover",
    online: "bg-surface text-ink ring-1 ring-inset ring-line",
  };
  return (
    <span title={title} className={`inline-flex items-center gap-2 whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${tones[tone]}`}>
      {tone === "online" && <span className="size-2 rounded-full bg-success" aria-hidden />}
      {children}
    </span>
  );
}

/** Initials on a neutral tile: the restaurant picture when there is none. */
export function Monogram({ text, className = "" }: { text: string; className?: string }) {
  const initials = text.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  return (
    <div aria-hidden className={`flex items-center justify-center bg-placeholder font-bold tracking-tight text-muted ${className}`}>
      {initials}
    </div>
  );
}

/** Rows of key/value pairs with tabular numbers on the right. */
export function KeyValues({ rows, className = "" }: { rows: [ReactNode, ReactNode][]; className?: string }) {
  return (
    <dl className={`space-y-2 text-sm ${className}`}>
      {Children.toArray(rows.map(([k, v]) => (
        <div className="flex justify-between gap-4"><dt className="text-muted">{k}</dt><dd className="num text-right">{v}</dd></div>
      )))}
    </dl>
  );
}

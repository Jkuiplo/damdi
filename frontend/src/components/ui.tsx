// Small design-system building blocks. Everything else is composed from these.
import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode, SelectHTMLAttributes } from "react";
import { LoaderCircle } from "lucide-react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "accent";

const variants: Record<Variant, string> = {
  // dark text on teal: the brand teal is too light for white text to be readable
  primary: "bg-primary text-ink hover:brightness-95 shadow-sm",
  accent: "bg-accent text-ink hover:brightness-95 shadow-sm",
  secondary: "bg-white text-ink border border-line hover:bg-primary-soft",
  ghost: "text-ink hover:bg-primary-soft",
  danger: "bg-white text-danger border border-danger/40 hover:bg-danger-soft",
};

export function Button({
  variant = "primary", loading, className = "", children, disabled, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; loading?: boolean }) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold
        transition disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-2
        focus-visible:outline-offset-2 focus-visible:outline-primary-dark ${variants[variant]} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
      {children}
    </button>
  );
}

/** A white box. With a label it becomes a named <article> (screen readers and tests can find it by name). */
export function Card({ className = "", label, children }: { className?: string; label?: string; children: ReactNode }) {
  const cls = `rounded-[var(--radius-card)] bg-white border border-line ${className}`;
  return label
    ? <article aria-label={label} className={cls}>{children}</article>
    : <div className={cls}>{children}</div>;
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-ink-muted">{hint}</span>}
    </label>
  );
}

const inputClass =
  "w-full rounded-xl border border-line bg-white px-3 py-2.5 text-sm text-ink placeholder:text-ink-muted/70 " +
  "focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/30";

export function Input(props: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} className={`${inputClass} ${props.className ?? ""}`} />;
}

export function Select(props: SelectHTMLAttributes<HTMLSelectElement>) {
  return <select {...props} className={`${inputClass} ${props.className ?? ""}`} />;
}

export function Spinner({ label = "Loading" }: { label?: string }) {
  return (
    <div className="flex items-center justify-center gap-2 py-10 text-ink-muted" role="status">
      <LoaderCircle className="size-5 animate-spin" aria-hidden /> {label}…
    </div>
  );
}

export function EmptyState({ icon, title, children }: { icon?: ReactNode; title: string; children?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-card)] border border-dashed
      border-line bg-white/60 px-6 py-12 text-center">
      {icon && <div className="text-primary-dark">{icon}</div>}
      <p className="font-semibold">{title}</p>
      {children && <div className="text-sm text-ink-muted">{children}</div>}
    </div>
  );
}

export function ErrorBox({ children }: { children: ReactNode }) {
  return (
    <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
      {children}
    </div>
  );
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
        {subtitle && <p className="mt-1 text-sm text-ink-muted">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

/** Square-ish placeholder "photo" for restaurants/items: brand colors + initials, no external images. */
export function Monogram({ text, className = "" }: { text: string; className?: string }) {
  const initials = text.split(/\s+/).filter((w) => /^\p{L}/u.test(w)).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
  const hue = [...text].reduce((h, c) => h + c.charCodeAt(0), 0) % 2 === 0;
  return (
    <div
      aria-hidden
      className={`flex items-center justify-center font-extrabold text-ink/80 ${
        hue ? "bg-gradient-to-br from-primary-soft to-primary/40" : "bg-gradient-to-br from-accent-soft to-accent/40"
      } ${className}`}
    >
      {initials}
    </div>
  );
}

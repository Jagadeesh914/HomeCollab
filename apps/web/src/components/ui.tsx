import {
  createContext, useCallback, useContext, useId, useMemo, useState,
  type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes,
} from "react";
import { Icon, type IconName } from "./icons";

export const cx = (...parts: Array<string | false | null | undefined>) => parts.filter(Boolean).join(" ");

// ---------- Button ----------
type Variant = "primary" | "accent" | "secondary" | "ghost" | "danger" | "dangerGhost";
const VARIANTS: Record<Variant, string> = {
  primary: "bg-brand-700 text-white hover:bg-brand-800 disabled:bg-brand-200",
  accent: "bg-saffron-400 text-ink hover:bg-saffron-500 disabled:opacity-60",
  secondary: "bg-white text-ink border border-line hover:bg-brand-50 disabled:text-ink-faint",
  ghost: "text-brand-700 hover:bg-brand-50 disabled:text-ink-faint",
  danger: "bg-danger-600 text-white hover:bg-danger-700 disabled:opacity-60",
  dangerGhost: "text-danger-600 hover:bg-danger-50 disabled:opacity-60",
};

export function Button({
  variant = "primary", size = "md", loading, icon, className, children, disabled, ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; loading?: boolean; icon?: IconName }) {
  const sizes = { sm: "h-8 px-3 text-sm", md: "h-10 px-4 text-sm", lg: "h-12 px-6 text-base" }[size];
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      className={cx("inline-flex items-center justify-center gap-2 rounded-lg font-semibold transition-colors", sizes, VARIANTS[variant], className)}
    >
      {loading ? <Spinner className="h-4 w-4" /> : icon ? <Icon name={icon} className="h-4 w-4" /> : null}
      {children}
    </button>
  );
}

export function Spinner({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg className={cx("hc-spin", className)} viewBox="0 0 24 24" fill="none" aria-label="Loading" role="status">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

// ---------- Form fields ----------
const FIELD = "w-full rounded-lg border border-line bg-white px-3 text-sm text-ink placeholder:text-ink-faint focus:border-brand-600 disabled:bg-mist";

export function Field({ label, hint, error, children, htmlFor, describedById }: {
  label: string; hint?: ReactNode; error?: string; children: ReactNode; htmlFor?: string; describedById?: string;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-sm font-semibold text-ink">{label}</label>
      {children}
      {error ? (
        <p id={describedById} className="text-sm text-danger-600" role="alert">{error}</p>
      ) : hint ? (
        <p id={describedById} className="text-xs text-ink-soft">{hint}</p>
      ) : null}
    </div>
  );
}

export function TextInput({ label, hint, error, className, id, ...rest }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode; error?: string }) {
  const auto = useId();
  const fid = id ?? auto;
  const msgId = error || hint ? `${fid}-desc` : undefined;
  return (
    <Field label={label} hint={hint} error={error} htmlFor={fid} describedById={msgId}>
      <input
        id={fid}
        {...rest}
        aria-invalid={Boolean(error)}
        aria-describedby={msgId}
        className={cx(FIELD, "h-10 transition-colors", error && "border-danger-600", className)}
      />
    </Field>
  );
}

export function TextArea({ label, hint, error, id, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { label: string; hint?: ReactNode; error?: string }) {
  const auto = useId();
  const fid = id ?? auto;
  const msgId = error || hint ? `${fid}-desc` : undefined;
  return (
    <Field label={label} hint={hint} error={error} htmlFor={fid} describedById={msgId}>
      <textarea
        id={fid}
        {...rest}
        aria-invalid={Boolean(error)}
        aria-describedby={msgId}
        className={cx(FIELD, "py-2 transition-colors", error && "border-danger-600")}
      />
    </Field>
  );
}

export function SelectInput({ label, hint, error, id, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { label: string; hint?: ReactNode; error?: string }) {
  const auto = useId();
  const fid = id ?? auto;
  const msgId = error || hint ? `${fid}-desc` : undefined;
  return (
    <Field label={label} hint={hint} error={error} htmlFor={fid} describedById={msgId}>
      <select
        id={fid}
        {...rest}
        aria-invalid={Boolean(error)}
        aria-describedby={msgId}
        className={cx(FIELD, "h-10 transition-colors", error && "border-danger-600")}
      >
        {children}
      </select>
    </Field>
  );
}

// ---------- Badges, states, layout ----------
type Tone = "neutral" | "brand" | "leaf" | "saffron" | "danger";
const TONES: Record<Tone, string> = {
  neutral: "bg-mist text-ink-soft border-line",
  brand: "bg-brand-50 text-brand-700 border-brand-100",
  leaf: "bg-leaf-50 text-leaf-700 border-leaf-100",
  saffron: "bg-saffron-50 text-saffron-700 border-saffron-100",
  danger: "bg-danger-50 text-danger-700 border-danger-100",
};

export function Badge({ tone = "neutral", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return <span className={cx("inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-semibold", TONES[tone], className)}>{children}</span>;
}

export function DemoBadge() {
  return <Badge tone="saffron" className="whitespace-nowrap">Demo data</Badge>;
}

const STATUS_TONE: Record<string, Tone> = {
  open: "brand", matched: "saffron", fulfilled: "leaf", cancelled: "neutral",
  pending: "saffron", accepted: "brand", in_progress: "brand", rejected: "danger", completed: "leaf",
};
const STATUS_LABELS: Record<string, string> = {
  in_progress: "In progress",
};
export function StatusBadge({ status }: { status: string }) {
  return <Badge tone={STATUS_TONE[status] ?? "neutral"} className="capitalize">{STATUS_LABELS[status] ?? status}</Badge>;
}

export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-bold text-ink sm:text-3xl">{title}</h1>
        {subtitle ? <p className="mt-1 max-w-2xl text-sm text-ink-soft">{subtitle}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </div>
  );
}

export function Panel({ title, action, children, className }: { title?: string; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-2xl border border-line bg-white shadow-xs transition-shadow hover:shadow-sm", className)}>
      {title ? (
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-3.5">
          <h2 className="text-base font-bold">{title}</h2>
          {action}
        </header>
      ) : null}
      <div className="p-5">{children}</div>
    </section>
  );
}

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div aria-hidden="true" className={cx("animate-pulse rounded-lg bg-mist", className)} />;
}

export function LoadingBlock({ label = "Loading" }: { label?: string }) {
  return (
    <div className="space-y-4 py-6" aria-busy="true" aria-label={label}>
      <div className="flex items-center gap-2 text-sm text-ink-soft">
        <Spinner className="h-4 w-4 text-brand-700" />
        <span>{label}...</span>
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-24 rounded-2xl" />
      </div>
      <Skeleton className="h-40 rounded-2xl" />
    </div>
  );
}

export function EmptyState({ icon = "info", title, children, action }: { icon?: IconName; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-line bg-white px-6 py-12 text-center">
      <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-brand-50 text-brand-700"><Icon name={icon} className="h-6 w-6" /></span>
      <h3 className="text-lg font-bold">{title}</h3>
      {children ? <p className="mt-1 max-w-md text-sm text-ink-soft">{children}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({ error, onRetry }: { error: Error | string; onRetry?: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center rounded-2xl border border-danger-100 bg-danger-50 px-6 py-10 text-center">
      <span className="mb-3 grid h-12 w-12 place-items-center rounded-full bg-danger-100 text-danger-600"><Icon name="alert" className="h-6 w-6" /></span>
      <h3 className="text-lg font-bold text-danger-700">Something went wrong</h3>
      <p className="mt-1 max-w-md text-sm text-danger-700">{typeof error === "string" ? error : error.message}</p>
      {onRetry ? <Button variant="secondary" className="mt-4" onClick={onRetry}>Try again</Button> : null}
    </div>
  );
}

export function InlineAlert({ tone = "info", children }: { tone?: "info" | "warn" | "error" | "success"; children: ReactNode }) {
  const styles = {
    info: "border-brand-100 bg-brand-50 text-brand-800",
    warn: "border-saffron-100 bg-saffron-50 text-saffron-700",
    error: "border-danger-100 bg-danger-50 text-danger-700",
    success: "border-leaf-100 bg-leaf-50 text-leaf-700",
  }[tone];
  return <div role={tone === "error" ? "alert" : "status"} className={cx("rounded-xl border px-4 py-3 text-sm", styles)}>{children}</div>;
}

// ---------- Toasts ----------
interface ToastItem { id: number; tone: "success" | "error"; text: string }
const ToastContext = createContext<{ toast: (tone: ToastItem["tone"], text: string) => void } | null>(null);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const toast = useCallback((tone: ToastItem["tone"], text: string) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs, { id, tone, text }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), 4500);
  }, []);
  const value = useMemo(() => ({ toast }), [toast]);
  return (
    <ToastContext.Provider value={value}>
      {children}
      <div aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-20 z-50 flex flex-col items-center gap-2 px-4 md:bottom-6">
        {items.map((t) => (
          <div key={t.id} className={cx("hc-rise pointer-events-auto flex max-w-md items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold shadow-lg", t.tone === "success" ? "bg-leaf-700 text-white" : "bg-danger-600 text-white")}>
            <Icon name={t.tone === "success" ? "check" : "alert"} className="h-4 w-4 shrink-0" />
            {t.text}
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used inside <ToastProvider>");
  return ctx.toast;
}

/** Destructive action with a two-step confirmation (no browser dialogs). */
export function ConfirmButton({ label, confirmLabel = "Yes, confirm", onConfirm, variant = "dangerGhost", size = "sm", disabled }: {
  label: string; confirmLabel?: string; onConfirm: () => void | Promise<void>; variant?: Variant; size?: "sm" | "md"; disabled?: boolean;
}) {
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!armed) return <Button variant={variant} size={size} disabled={disabled} onClick={() => setArmed(true)}>{label}</Button>;
  return (
    <span className="inline-flex items-center gap-2">
      <Button variant="danger" size={size} loading={busy} onClick={async () => { setBusy(true); try { await onConfirm(); } finally { setBusy(false); setArmed(false); } }}>{confirmLabel}</Button>
      <Button variant="ghost" size={size} onClick={() => setArmed(false)}>Keep</Button>
    </span>
  );
}

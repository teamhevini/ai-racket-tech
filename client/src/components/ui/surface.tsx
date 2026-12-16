import * as React from "react";
import { cn } from "@/lib/utils";

export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-3xl bg-surface", className)} {...props} />;
}

type Tone = "neutral" | "brand" | "grass" | "clay" | "hard" | "ball";
const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-muted",
  brand: "bg-brand-soft text-brand",
  grass: "bg-grass-soft text-grass",
  clay: "bg-clay-soft text-clay",
  hard: "bg-hard-soft text-hard",
  ball: "bg-ink text-bg",
};

export function Badge({ tone = "neutral", className, ...props }: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs font-medium leading-none", tones[tone], className)}
      {...props}
    />
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("skeleton", className)} aria-hidden />;
}

export function EmptyState({
  icon,
  title,
  body,
  action,
  className,
}: {
  icon?: React.ReactNode;
  title: string;
  body?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center rounded-3xl bg-surface px-6 py-12 text-center", className)}>
      {icon && (
        <div className="relative mb-5 grid size-[4.5rem] place-items-center rounded-full border-[1.5px] border-ink text-ink before:absolute before:inset-1 before:rounded-full before:border before:border-ink/30 [&_svg]:size-6" aria-hidden>
          {icon}
        </div>
      )}
      <h3 className="display text-[1.375rem] leading-tight">{title}</h3>
      {body && <p className="mt-2 max-w-[19rem] text-[0.9375rem] leading-normal text-muted">{body}</p>}
      {action && <div className="mt-6">{action}</div>}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
  className,
}: {
  eyebrow?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <header className={cn("mb-6 flex flex-wrap items-end justify-between gap-4 sm:mb-8", className)}>
      <div className="min-w-0">
        {eyebrow && <p className="eyebrow mb-2">{eyebrow}</p>}
        <h1 className="display text-[2.125rem] leading-[1.1] sm:text-5xl">{title}</h1>
        {description && <p className="mt-2 max-w-xl text-[1.0625rem] leading-snug text-muted">{description}</p>}
      </div>
      {action}
    </header>
  );
}

export function Stat({ label, value, hint }: { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 truncate text-lg font-semibold tabular text-ink">{value}</p>
      {hint && <p className="text-2xs text-faint">{hint}</p>}
    </div>
  );
}

/** Segmented control for small mutually exclusive choices. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; label: React.ReactNode }>;
  label: string;
  className?: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex rounded-full bg-surface-2 p-[3px]", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "flex-1 whitespace-nowrap min-h-11 rounded-full px-4 py-2 text-[0.9375rem] font-medium transition-all duration-200 ease-spring",
            value === o.value ? "bg-surface text-ink shadow-[0_1px_4px_rgb(0_0_0/0.14)] dark:bg-ink/20" : "text-muted hover:text-ink",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Large tappable choice chip used in forms and the setup wizard. */
export function Chip({
  selected,
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { selected?: boolean }) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={cn(
        "min-h-11 rounded-full px-4 py-2.5 text-[0.9375rem] font-medium transition-all duration-200 ease-spring active:scale-[0.97]",
        selected ? "bg-ink text-bg" : "bg-surface text-ink ring-1 ring-inset ring-line hover:ring-ink/30",
        className,
      )}
      {...props}
    />
  );
}

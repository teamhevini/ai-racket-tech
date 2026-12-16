import * as React from "react";
import { Link } from "wouter";
import { FlaskConical, Star } from "lucide-react";
import { Burst, OpenArrow } from "@/components/motion";
import { Badge } from "@/components/ui/surface";
import { cn } from "@/lib/utils";
import i18n from "i18next";

const tr = (k: string, o?: Record<string, unknown>) => i18n.t(`bits.${k}`, { ns: "market", ...o });

export function RatingInline({ rating, className }: { rating?: { avg: number | null; count: number } | null; className?: string }) {
  if (!rating?.avg || !rating.count) return <span className={cn("text-sm text-muted", className)}>{i18n.t("card.newOn", { ns: "stringers" })}</span>;
  return (
    <span className={cn("inline-flex items-center gap-1 text-sm", className)}>
      <Star className="size-3.5 fill-current" aria-hidden />
      <span className="font-semibold tabular">{rating.avg.toFixed(1)}</span>
      <span className="text-muted">({rating.count})</span>
      <span className="sr-only">{tr("outOf5", { count: rating.count })}</span>
    </span>
  );
}

/** Short facts about a shop as one quiet line, a dot between each. Plain words instead of a row of badges. */
export function Facts({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("text-sm leading-normal text-muted [&>*]:inline-block [&>*:not(:last-child)]:after:mx-1 [&>*:not(:last-child)]:after:font-normal [&>*:not(:last-child)]:after:text-muted [&>*:not(:last-child)]:after:content-['·']", className)}>{children}</p>;
}

export function VerifiedShop() {
  return <span>{tr("verified")}</span>;
}

/**
 * Disclosure for a shop run by the team behind 10IS (Hevini). Shown wherever a
 * player sees the shop; it never changes where the shop sits in a list.
 */
export const RUN_BY_10IS = "Run by the team behind 10IS";
export function RunBy10is() {
  return (
    <span className="font-medium text-ink" title={tr("runByTitle")}>
      {tr("runBy")}
    </span>
  );
}

export function DemoNote() {
  return <span title={tr("demoTitle")}>{tr("demo")}</span>;
}

/** Its place in a list, like a platform number on a sign. Nearest first is the only order; nobody can pay to move up. */
export function Rank({ n }: { n?: number }) {
  if (!n) return null;
  return (
    <span aria-hidden className="grid size-8 shrink-0 place-items-center rounded-lg bg-ink text-[0.9375rem] font-bold tabular text-bg">
      {n}
    </span>
  );
}

/** A card that goes somewhere else: words, then an arrow. `label` is the small line above the words. */
export function GoCard({ href, icon, label, title, body, className }: { href: string; icon?: React.ReactNode; label?: string; title: React.ReactNode; body?: React.ReactNode; className?: string }) {
  return (
    <Link href={href} className={cn("lift flex min-h-16 items-center gap-3.5 rounded-3xl bg-surface px-4 py-3.5 sm:px-5", className)}>
      {icon && (
        <span className="shrink-0 [&_svg]:size-[1.375rem] [&_svg]:stroke-[1.75]" aria-hidden>
          {icon}
        </span>
      )}
      <span className="min-w-0 flex-1">
        {label && <span className="block text-[0.9375rem] leading-snug text-muted">{label}</span>}
        <span className={cn("block text-[1.0625rem] font-semibold leading-snug", label && "truncate")}>{title}</span>
        {body && <span className="block text-[0.9375rem] leading-snug text-muted">{body}</span>}
      </span>
      <OpenArrow className="text-muted" />
    </Link>
  );
}

export function DemoBadge({ what }: { what?: string }) {
  return (
    <Badge tone="neutral" title={tr("demoTitle")}>
      <FlaskConical className="size-3.5" /> {what ?? tr("demo")}
    </Badge>
  );
}

/** Interactive or read-only 1–5 stars. */
export function Stars({
  value,
  onChange,
  disabled,
  size = "md",
}: {
  value: number | null;
  onChange?: (v: number) => void;
  disabled?: boolean;
  size?: "sm" | "md";
}) {
  const [hover, setHover] = React.useState<number | null>(null);
  const shown = hover ?? value ?? 0;
  const icon = size === "sm" ? "size-4" : "size-7";
  if (!onChange) {
    return (
      <span className="inline-flex gap-0.5" aria-label={tr("starsOf5", { value: value ?? 0 })}>
        {[1, 2, 3, 4, 5].map((n) => (
          <Star key={n} className={cn(icon, n <= shown ? "fill-current text-ink" : "fill-current text-ink/15")} aria-hidden />
        ))}
      </span>
    );
  }
  return (
    <div role="radiogroup" aria-label={tr("rate")} className="inline-flex" onMouseLeave={() => setHover(null)}>
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          aria-label={tr("star", { count: n })}
          disabled={disabled}
          onMouseEnter={() => setHover(n)}
          onClick={() => onChange(n)}
          className="grid size-11 place-items-center rounded-full transition-transform active:scale-90 disabled:opacity-50"
        >
          <Burst on={n === 5 && value === 5}>
            <Star className={cn(icon, "fill-current transition-colors", n <= shown ? "text-ink" : "text-ink/15")} aria-hidden />
          </Burst>
        </button>
      ))}
    </div>
  );
}

/** Editorial spec 1–10 as a bar. */
export function SpecBar({ label, value, accent }: { label: string; value: number; accent?: string | null }) {
  return (
    <div>
      <div className="mb-1.5 flex items-baseline justify-between text-sm">
        <span className="text-muted">{label}</span>
        <span className="font-mono font-semibold tabular">{value}/10</span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-surface-2" role="meter" aria-valuemin={1} aria-valuemax={10} aria-valuenow={value} aria-label={label}>
        <div className="h-full rounded-full bg-ink" style={{ width: `${value * 10}%`, backgroundColor: accent ?? undefined }} />
      </div>
    </div>
  );
}

/** Pick a readable text colour for an arbitrary brand accent. */
export function readableOn(hex: string | null | undefined): "light" | "dark" {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex ?? "");
  if (!m) return "light";
  const n = parseInt(m[1], 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? "dark" : "light";
}

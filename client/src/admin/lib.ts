import * as React from "react";
import { useLocation, useSearch } from "wouter";
import { useQuery, type UseQueryOptions } from "@tanstack/react-query";
import { RANGE_PRESETS, type RangePreset } from "@shared/admin-range";

/** Every command centre route lives under this prefix. */
export const CC = "/admin";

// ─── Shared response shapes ─────────────────────────────────────────────────

export type Format = "int" | "cents" | "pct" | "ratio" | "days" | "one" | "secs";
export interface Point {
  t: string; // yyyy-mm-dd bucket start
  v: number;
}
export interface Metric {
  key: string;
  label: string;
  value: number;
  prev: number | null;
  change: number | null;
  format: Format;
  spark?: Point[];
  hint?: string;
}
export interface RangeInfo {
  preset: RangePreset | "custom";
  label: string;
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  bucket: "day" | "week" | "month";
}

// ─── Range in the URL (?range=30d or ?from=…&to=…), so links and screenshots keep it ──

export interface RangeState {
  range: RangePreset | "custom";
  from?: string;
  to?: string;
  /** Query string to append to API calls, e.g. "range=30d". */
  qs: string;
}

export function useRange(): [RangeState, (next: { range?: RangePreset; from?: string; to?: string }) => void] {
  const search = useSearch();
  const [location, navigate] = useLocation();
  const params = new URLSearchParams(search);
  const from = params.get("from") ?? undefined;
  const to = params.get("to") ?? undefined;
  const raw = params.get("range") ?? "30d";
  const range: RangeState["range"] = from ? "custom" : (RANGE_PRESETS as readonly string[]).includes(raw) ? (raw as RangePreset) : "30d";
  const qs = from ? `from=${from}${to ? `&to=${to}` : ""}` : `range=${range}`;
  const set = React.useCallback(
    (next: { range?: RangePreset; from?: string; to?: string }) => {
      const p = new URLSearchParams(window.location.search);
      p.delete("range");
      p.delete("from");
      p.delete("to");
      if (next.from) {
        p.set("from", next.from);
        if (next.to) p.set("to", next.to);
      } else if (next.range && next.range !== "30d") p.set("range", next.range);
      const q = p.toString();
      navigate(`${location}${q ? `?${q}` : ""}`, { replace: true });
    },
    [location, navigate],
  );
  return [{ range, from, to, qs }, set];
}

/** Carry the current range onto a link inside the command centre. */
export function useCcHref() {
  const search = useSearch();
  return (path: string) => {
    const p = new URLSearchParams(search);
    const keep = new URLSearchParams();
    for (const k of ["range", "from", "to"]) {
      const v = p.get(k);
      if (v) keep.set(k, v);
    }
    const q = keep.toString();
    return `${path}${q ? (path.includes("?") ? "&" : "?") + q : ""}`;
  };
}

/** GET an admin endpoint with the current range. */
export function useCc<T>(path: string, extra?: Record<string, string | number | undefined | null>, opts?: Partial<UseQueryOptions<T>>) {
  const [r] = useRange();
  const p = new URLSearchParams(r.qs);
  for (const [k, v] of Object.entries(extra ?? {})) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  return useQuery<T>({ queryKey: [`${path}?${p.toString()}`], placeholderData: (prev) => prev, ...opts } as UseQueryOptions<T>);
}

// ─── Formatting ─────────────────────────────────────────────────────────────

const intFmt = new Intl.NumberFormat("en-US");
const compactFmt = new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 1 });

export function fmt(value: number | null | undefined, format: Format = "int", opts: { compact?: boolean } = {}): string {
  if (value == null || !Number.isFinite(value)) return "—";
  switch (format) {
    case "cents": {
      const dollars = value / 100;
      if (opts.compact && Math.abs(dollars) >= 10_000) return `$${compactFmt.format(dollars)}`;
      return `$${intFmt.format(Math.round(dollars))}`;
    }
    case "pct":
      return `${value >= 10 || value === 0 ? Math.round(value) : value.toFixed(1)}%`;
    case "ratio":
      return `${value.toFixed(value >= 10 ? 0 : 1)}×`;
    case "days":
      return `${value.toFixed(value >= 10 ? 0 : 1)}d`;
    case "one":
      return value.toFixed(1);
    case "secs": {
      const s = Math.round(value);
      return s < 60 ? `${s}s` : s % 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s / 60}m`;
    }
    default:
      return opts.compact && Math.abs(value) >= 10_000 ? compactFmt.format(value) : intFmt.format(Math.round(value));
  }
}

export function fmtChange(change: number | null): string {
  if (change == null) return "new";
  const a = Math.abs(change);
  return `${change > 0 ? "+" : change < 0 ? "−" : ""}${a >= 100 ? intFmt.format(Math.round(a)) : a.toFixed(a >= 10 ? 0 : 1)}%`;
}

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const monthYear = new Intl.DateTimeFormat("en-US", { month: "short", year: "2-digit", timeZone: "UTC" });
export const tickLabel = (iso: string, bucket: RangeInfo["bucket"] = "day") =>
  bucket === "month" ? monthYear.format(new Date(`${iso}T00:00:00Z`)) : shortDate.format(new Date(`${iso}T00:00:00Z`));

export function ago(iso: string | null | undefined): string {
  if (!iso) return "—";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)}d ago`;
  if (s < 86400 * 365) return `${Math.floor(s / (86400 * 30))}mo ago`;
  return `${Math.floor(s / (86400 * 365))}y ago`;
}

// ─── Theme tokens for charts (SVG attributes can't read CSS variables) ─────

const TOKENS = ["ink", "muted", "faint", "line", "surface", "surface-2", "brand", "grass", "ball", "clay", "hard", "mark"] as const;

/**
 * Chart series: ink first, then quiet tints in clear lightness steps so they stay apart in gray too.
 * c1 ink, c2 slate, c3 sage, c4 sand, c5 light gray. The accent ("mark") is for the one thing to watch.
 */
const CHART = {
  light: { c1: "rgb(17,19,18)", c2: "rgb(84,110,130)", c3: "rgb(138,165,141)", c4: "rgb(206,174,124)", c5: "rgb(195,198,194)" },
  dark: { c1: "rgb(245,245,242)", c2: "rgb(140,170,192)", c3: "rgb(104,138,109)", c4: "rgb(168,132,84)", c5: "rgb(96,101,98)" },
} as const;
export type Token = (typeof TOKENS)[number] | keyof typeof CHART.light;

function readTokens(): Record<Token, string> {
  const cs = getComputedStyle(document.documentElement);
  const out = { ...CHART[document.documentElement.dataset.theme === "dark" ? "dark" : "light"] } as Record<Token, string>;
  for (const t of TOKENS) out[t] = `rgb(${cs.getPropertyValue(`--${t}`).trim().split(/\s+/).join(",")})`;
  return out;
}

/** Resolved colours for the current day/night theme; re-reads when the theme flips. */
export function useTokens(): Record<Token, string> {
  const [tokens, setTokens] = React.useState(readTokens);
  React.useEffect(() => {
    const obs = new MutationObserver(() => setTokens(readTokens()));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);
  return tokens;
}

/** Categorical series colours, in order. */
export const SERIES: Token[] = ["c1", "c2", "c3", "c4", "c5"];

/** Trigger a CSV download from an admin endpoint (session cookie goes along). */
export function downloadHref(path: string, qs: string) {
  return `${path}${path.includes("?") ? "&" : "?"}${qs}`;
}

import type { Request, RequestHandler } from "express";
import { resolveRange, pctChange, type ResolvedRange } from "@shared/admin-range";
import type { Facts } from "./facts";

/** Resolve ?range= / ?from=&to= against the data's first day. */
export function rangeOf(req: Request, f: Facts): ResolvedRange {
  const q = req.query as Record<string, string | undefined>;
  return resolveRange({ range: q.range, from: q.from, to: q.to }, new Date(), f.earliest);
}

/** Admin data is never cached by the browser, a proxy or a shared device. */
export const noStore: RequestHandler = (_req, res, next) => {
  res.setHeader("Cache-Control", "no-store, private");
  res.setHeader("X-Robots-Tag", "noindex");
  next();
};

export interface Metric {
  key: string;
  label: string;
  value: number;
  prev: number | null;
  change: number | null;
  format: "int" | "cents" | "pct" | "ratio" | "days";
  spark?: Array<{ t: string; v: number }>;
  hint?: string;
}

export function metric(m: Omit<Metric, "change">): Metric {
  return { ...m, change: m.prev == null ? null : pctChange(m.value, m.prev) };
}

export function rangePayload(r: ResolvedRange) {
  return {
    preset: r.preset,
    label: r.label,
    from: r.from.toISOString(),
    to: r.to.toISOString(),
    prevFrom: r.prevFrom.toISOString(),
    prevTo: r.prevTo.toISOString(),
    bucket: r.bucket,
  };
}

export function csvEscape(v: unknown): string {
  const s = v == null ? "" : String(v);
  // Neutralise spreadsheet formula injection as well as quoting.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}
export const toCsv = (rows: unknown[][]) => rows.map((r) => r.map(csvEscape).join(",")).join("\r\n") + "\r\n";

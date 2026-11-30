/**
 * Date ranges for the command centre, shared by server and client so both agree
 * on what "last 30 days" and "previous period" mean. All boundaries are UTC.
 */

export const RANGE_PRESETS = ["today", "7d", "30d", "90d", "12m", "all"] as const;
export type RangePreset = (typeof RANGE_PRESETS)[number];
export type Bucket = "day" | "week" | "month";

export interface ResolvedRange {
  preset: RangePreset | "custom";
  from: Date; // inclusive
  to: Date; // exclusive
  prevFrom: Date;
  prevTo: Date;
  bucket: Bucket;
  label: string;
}

const DAY = 86_400_000;
export const startOfUtcDay = (d: Date) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));

/** The first day anything could exist. 10IS v1 launched in 2025. */
export const EPOCH = new Date(Date.UTC(2025, 0, 1));

export const PRESET_LABEL: Record<RangePreset, string> = {
  today: "Today",
  "7d": "Last 7 days",
  "30d": "Last 30 days",
  "90d": "Last 90 days",
  "12m": "Last 12 months",
  all: "All time",
};

export function pickBucket(ms: number): Bucket {
  if (ms <= 62 * DAY) return "day";
  if (ms <= 200 * DAY) return "week";
  return "month";
}

/**
 * Resolve a preset or a custom from/to (YYYY-MM-DD, inclusive end) into a range and
 * the equal-length period immediately before it.
 */
export function resolveRange(q: { range?: string; from?: string; to?: string }, now = new Date(), earliest = EPOCH): ResolvedRange {
  const tomorrow = new Date(startOfUtcDay(now).getTime() + DAY);
  let preset: ResolvedRange["preset"] = (RANGE_PRESETS as readonly string[]).includes(q.range ?? "") ? (q.range as RangePreset) : "30d";
  let from: Date;
  let to = tomorrow;
  const iso = /^\d{4}-\d{2}-\d{2}$/;
  if (q.from && iso.test(q.from)) {
    preset = "custom";
    from = new Date(`${q.from}T00:00:00Z`);
    if (q.to && iso.test(q.to)) to = new Date(new Date(`${q.to}T00:00:00Z`).getTime() + DAY);
    if (!(from < to)) from = new Date(to.getTime() - DAY);
  } else {
    switch (preset) {
      case "today":
        from = startOfUtcDay(now);
        break;
      case "7d":
        from = new Date(tomorrow.getTime() - 7 * DAY);
        break;
      case "90d":
        from = new Date(tomorrow.getTime() - 90 * DAY);
        break;
      case "12m":
        from = new Date(Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth() + 1, 1));
        break;
      case "all":
        from = startOfUtcDay(earliest);
        break;
      default:
        from = new Date(tomorrow.getTime() - 30 * DAY);
    }
  }
  const len = to.getTime() - from.getTime();
  const fmt = (d: Date) => d.toISOString().slice(0, 10);
  return {
    preset,
    from,
    to,
    prevFrom: new Date(from.getTime() - len),
    prevTo: from,
    bucket: preset === "today" ? "day" : pickBucket(len),
    label: preset === "custom" ? `${fmt(from)} – ${fmt(new Date(to.getTime() - DAY))}` : PRESET_LABEL[preset],
  };
}

/** Start of the bucket containing `d`. Weeks start on Monday. */
export function bucketStart(d: Date, bucket: Bucket): Date {
  const day = startOfUtcDay(d);
  if (bucket === "day") return day;
  if (bucket === "month") return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  const dow = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - dow * DAY);
}

export function nextBucket(d: Date, bucket: Bucket): Date {
  if (bucket === "day") return new Date(d.getTime() + DAY);
  if (bucket === "week") return new Date(d.getTime() + 7 * DAY);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
}

/** Every bucket start from `from` up to (not including) `to`. */
export function bucketsBetween(from: Date, to: Date, bucket: Bucket): Date[] {
  const out: Date[] = [];
  for (let b = bucketStart(from, bucket); b < to; b = nextBucket(b, bucket)) out.push(b);
  return out;
}

export const isoDay = (d: Date) => d.toISOString().slice(0, 10);

/** Percent change, or null when there's nothing to compare against. */
export function pctChange(current: number, previous: number): number | null {
  if (!previous) return current ? null : 0;
  return ((current - previous) / Math.abs(previous)) * 100;
}

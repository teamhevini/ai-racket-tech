// Shared by the Watchman and the Analyst. Plain Node, no packages, so a cloud run needs no install.

export const BASE = (process.env.OPS_BASE_URL || "https://10is.app").replace(/\/$/, "");
export const HOUR = 3_600_000;
export const DAY = 24 * HOUR;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** One GET. Never throws: a site that's down is an answer, not a crash. */
export async function get(path, { headers = {}, timeout = 15_000 } = {}) {
  const started = Date.now();
  try {
    const res = await fetch(path.startsWith("http") ? path : BASE + path, { headers: { "User-Agent": "10IS-Watchman", ...headers }, signal: AbortSignal.timeout(timeout) });
    const body = await res.text();
    return { status: res.status, type: res.headers.get("content-type") ?? "", body, ms: Date.now() - started };
  } catch (err) {
    return { status: 0, type: "", body: "", ms: Date.now() - started, error: err?.name === "TimeoutError" ? "no answer in time" : "couldn't connect" };
  }
}

/** Tries again before believing bad news: a deploy takes the site away for a few seconds. */
export async function getSure(path, good, opts = {}) {
  const wait = Number(process.env.OPS_RETRY_MS ?? 20_000);
  let r;
  for (let i = 0; i < 3; i++) {
    if (i) await sleep(wait);
    r = await get(path, opts);
    if (good(r)) return r;
    if (r.status === 401 || r.status === 404) return r; // waiting won't change these
  }
  return r;
}

/**
 * The counts-only status page. In a cloud run, Claude's network adds the token on the way out and the
 * agent never sees it. Elsewhere (GitHub, a test) it comes from OPS_READ_TOKEN.
 */
export async function getStatus() {
  const token = process.env.OPS_READ_TOKEN?.trim();
  const r = await getSure("/api/ops/status", (x) => x.status === 200, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  if (r.status !== 200) {
    const why =
      r.status === 401 ? "the status page refused the token" : r.status === 404 ? "OPS_READ_TOKEN isn't set on Railway, or is shorter than 32 characters" : r.status ? `the status page answered with error ${r.status}` : `the status page: ${r.error}`;
    return { status: null, why, code: r.status };
  }
  try {
    const status = JSON.parse(r.body);
    if (!status?.at || !status.email || !Array.isArray(status.days) || !Array.isArray(status.weeks)) throw new Error();
    return { status, why: null, code: 200 };
  } catch {
    return { status: null, why: "the status page sent something I can't read", code: 200 };
  }
}

export const day = (d) => new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", month: "short", day: "numeric" }).format(new Date(d));
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
export function agoText(from, now) {
  const h = (new Date(now) - new Date(from)) / HOUR;
  if (h < 1) return "less than an hour ago";
  if (h < 48) return `${plural(Math.round(h), "hour")} ago`;
  return `${plural(Math.round(h / 24), "day")} ago`;
}

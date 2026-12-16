/** Only allow same-site relative redirects. */
export function safeNext(search: string, fallback = "/") {
  const next = new URLSearchParams(search).get("next");
  if (!next?.startsWith("/")) return fallback;
  try {
    // Let the browser's own rules decide where this leads ("//", "/\\" and hidden tabs all point to other sites).
    return new URL(next, window.location.origin).origin === window.location.origin ? next : fallback;
  } catch {
    return fallback;
  }
}

const AFTER_RESET = "10is-after-reset";

/** The reset link opens from an email, often in a new tab, so where they were going waits here for an hour. */
export function rememberNext(search: string) {
  try {
    const next = safeNext(search, "");
    if (next) localStorage.setItem(AFTER_RESET, JSON.stringify({ next, at: Date.now() }));
    else if (!new URLSearchParams(search).has("again")) localStorage.removeItem(AFTER_RESET); // "again": the first link had expired
  } catch {
    /* private mode */
  }
}

export function takeNext(fallback: string) {
  try {
    const kept = JSON.parse(localStorage.getItem(AFTER_RESET) ?? "null") as { next?: unknown; at?: unknown } | null;
    localStorage.removeItem(AFTER_RESET);
    if (typeof kept?.next !== "string" || typeof kept.at !== "number" || Date.now() - kept.at > 60 * 60_000) return fallback;
    return safeNext(`?next=${encodeURIComponent(kept.next)}`, fallback);
  } catch {
    return fallback;
  }
}

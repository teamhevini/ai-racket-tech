/**
 * Counts visits for Admin → Visitors, without cookies. Nothing is kept in the browser, except a mark
 * on devices that have logged in to Admin so our own visits stay out. The server side is
 * server/visits/record.ts, and what we promise about it is in the privacy policy.
 */

const TEAM = "10is-team";
/** Away this long, and coming back is a new visit. Same as VISIT_GAP on the server. */
const GAP = 30 * 60_000;
/** A page left open with nobody there stops adding time. */
const IDLE = 5 * 60_000;

const isTeam = () => {
  try {
    return localStorage.getItem(TEAM) === "1";
  } catch {
    return false;
  }
};
export function markTeamDevice() {
  try {
    localStorage.setItem(TEAM, "1");
  } catch {
    /* storage blocked: the log-in itself still keeps these visits out */
  }
}

function send(data: Record<string, unknown>, leaving = false) {
  const json = JSON.stringify({ ...data, ...(isTeam() ? { team: true } : {}), ...(navigator.webdriver ? { webdriver: true } : {}) });
  try {
    if (leaving && navigator.sendBeacon?.("/api/visit", new Blob([json], { type: "application/json" }))) return;
    void fetch("/api/visit", { method: "POST", headers: { "Content-Type": "application/json" }, body: json, keepalive: true, credentials: "same-origin" }).catch(() => {});
  } catch {
    /* counting never gets in the way of the page */
  }
}

let path: string | null = null;
let first = true;
let started = false;
let seconds = 0;
let reported = false;
let lastUsed = Date.now();
let hiddenAt: number | null = null;

function view() {
  // Chrome can load a page ahead of time that nobody ends up opening. Count it when it is shown.
  if ((document as Document & { prerendering?: boolean }).prerendering) return document.addEventListener("prerenderingchange", view, { once: true });
  const p = new URLSearchParams(first ? window.location.search : "");
  const utm = { source: p.get("utm_source") ?? undefined, medium: p.get("utm_medium") ?? undefined, campaign: p.get("utm_campaign") ?? undefined };
  send({
    kind: "view",
    path,
    timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    touch: navigator.maxTouchPoints > 1,
    // Only the page load knows where someone came from.
    ...(first ? { referrer: document.referrer.slice(0, 2000) || undefined, ...(utm.source || utm.medium || utm.campaign ? { utm } : {}) } : {}),
  });
  first = false;
}

function flush(leaving = false) {
  if (seconds < 1) return;
  send({ kind: "time", seconds }, leaving);
  seconds = 0;
  reported = true;
}

function start() {
  started = true;
  const used = () => (lastUsed = Date.now());
  for (const e of ["pointerdown", "pointermove", "keydown", "scroll", "touchstart"]) window.addEventListener(e, used, { passive: true, capture: true });
  setInterval(() => {
    if (document.hidden || path === null || Date.now() - lastUsed > IDLE) return;
    seconds++;
    // Soon the first time, in case the browser never says goodbye. Then once a minute.
    if (seconds >= (reported ? 60 : 10)) flush();
  }, 1000);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      hiddenAt = Date.now();
      flush(true);
      return;
    }
    used();
    if (hiddenAt && Date.now() - hiddenAt > GAP && path !== null) view();
    hiddenAt = null;
  });
  window.addEventListener("pagehide", () => flush(true));
}

/** Call with each new address. Admin is never counted, and the same address twice in a row is one view. */
export function countPage(next: string) {
  const admin = /^\/admin(\/|$)/.test(next);
  // /onboarding only forwards to /setup.
  if (next === "/onboarding" || next === path) return;
  flush();
  path = admin ? null : next;
  if (admin) return;
  if (!started) start();
  lastUsed = Date.now();
  view();
}

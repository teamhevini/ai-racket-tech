// The Watchman: is 10IS up, are emails going out, did anything stop?
// Run: node agents/watchman.mjs   Exit code 0 = fine or worth a look, 1 = broken, 3 = couldn't check.
// It only reads. It never sends, changes or fixes anything.
import { pathToFileURL } from "node:url";
import { HOUR, agoText, day, getStatus, getSure, plural } from "./lib.mjs";

export async function look() {
  const home = await getSure("/", (r) => r.status === 200 && r.body.includes("<title>10IS"));
  const script = home.body.match(/src="(\/assets\/[^"]+\.js)"/)?.[1] ?? null;
  const [code, setup, search, numbers] = await Promise.all([
    script ? getSure(script, (r) => r.status === 200 && /javascript/.test(r.type)) : null,
    getSure("/setup", (r) => r.status === 200),
    getSure("/api/rackets/search?q=pure", hasRackets),
    getStatus(),
  ]);
  return { now: new Date().toISOString(), home, script, code, setup, search, numbers };
}

function hasRackets(r) {
  if (r.status !== 200) return false;
  try {
    return JSON.parse(r.body).length > 0;
  } catch {
    return false;
  }
}

/** What stopped: nothing in the last `recent` days, when the days before say to expect at least 5. */
function wentQuiet(days, key, recent) {
  const now = days.slice(0, recent).reduce((n, d) => n + d[key], 0);
  const before = days.slice(recent);
  const usual = (before.reduce((n, d) => n + d[key], 0) / before.length) * recent;
  return now === 0 && usual >= 5 ? Math.round(usual) : null;
}

/** Turns what was seen into broken / worth a look / fine. Kept apart from the network so tests can feed it bad days. */
export function judge(seen) {
  const broken = [];
  const worth = [];
  const fine = [];
  const { home, script, code, setup, search, numbers } = seen;
  const what = (r) => (r.status ? `error ${r.status}` : r.error);

  const upBefore = broken.length;
  if (home.status !== 200) broken.push(`The site is down: ${what(home)}.`);
  else if (!home.body.includes("<title>10IS")) broken.push("The front page loads but isn't the 10IS page.");
  else {
    if (!script) broken.push("The front page has no app code in it, so players see a blank page.");
    else if (code.status !== 200 || !/javascript/.test(code.type)) broken.push("The app's code doesn't load, so players see a blank page.");
    if (setup.status !== 200) broken.push(`The string finder page fails: ${what(setup)}.`);
    if (!hasRackets(search)) broken.push(`Racket search finds nothing (${search.status === 200 ? "empty answer" : what(search)}). The database may be down.`);
  }
  if (broken.length === upBefore) {
    if (home.ms > 5_000) worth.push(`The front page took ${(home.ms / 1000).toFixed(1)} seconds to load.`);
    fine.push("Site up, string finder opens, racket search works.");
  }

  const s = numbers.status;
  if (!s) {
    // A server error on this page is a problem with 10IS. A missing or wrong token is a problem with our setup.
    const blind = numbers.code === 401 || numbers.code === 404 || broken.length > 0;
    if (!blind) broken.push(`Couldn't read emails and sign-ups: ${numbers.why}.`);
    return finish(seen, { broken, worth, fine, blind: blind ? numbers.why : null });
  }

  const now = new Date(s.at);
  const age = (t) => (t ? now - new Date(t) : Infinity);
  const e = s.email;
  const sv = s.server;

  // ── Email ──
  const emailBefore = broken.length + worth.length;
  if (!s.ready.email) broken.push("Email is switched off: RESEND_API_KEY is missing on Railway.");
  else {
    const lastFail = e.lastFailedAt ? new Date(e.lastFailedAt) : null;
    const worksSince = lastFail && e.lastSentAt && new Date(e.lastSentAt) > lastFail;
    const failing = e.failedInARow > 0 || e.failedLastDay > 0;
    // One email that fails while others got through today is usually one mistyped address.
    const justOne = e.failedLastDay <= 1 && e.failedInARow <= 3 && age(e.lastSentAt) < 24 * HOUR;
    if (failing && !worksSince && justOne) worth.push(`One email failed in the last day. It may be a mistyped address. The last one that went out was ${agoText(e.lastSentAt, now)}.`);
    else if (failing && !worksSince) broken.push(`Emails are failing. ${e.lastSentAt ? `The last one that went out was ${agoText(e.lastSentAt, now)}.` : "None has ever gone out."}`);
    else if (failing) worth.push(`${plural(Math.max(e.failedInARow, e.failedLastDay), "email")} failed in the last day, but later ones went out.`);
    else if (age(e.lastSentAt) > 30 * HOUR) {
      if (s.ready.dailyEmailCheck) broken.push(`No email has gone out for ${agoText(e.lastSentAt ?? 0, now).replace(" ago", "")}, not even the daily check.`);
      else worth.push(`Can't tell if email works: nothing was due, and the daily email check is off. ${e.lastSentAt ? `The last email went out ${agoText(e.lastSentAt, now)}.` : ""}`.trim());
    }
    if (e.gaveUpLastWeek) worth.push(`${plural(e.gaveUpLastWeek, "email")} failed three times this week and won't be tried again.`);
    if (e.stuckLastWeek) worth.push(`${plural(e.stuckLastWeek, "email")} got stuck halfway.`);
  }
  if (s.ready.email && !s.ready.marketing) worth.push("Welcome and weekly emails are paused (EMAIL_PROGRAM_PAUSED, or COMPANY_POSTAL_ADDRESS is missing).");
  else if (s.ready.email) {
    if (e.newPlayersWithoutWelcome) worth.push(`${plural(e.newPlayersWithoutWelcome, "new person", "new people")} never got a welcome email.`);
    if (!e.weeklySentLast8Days && s.totals.optedIn >= 5) worth.push("No weekly email has gone out in 8 days.");
  }
  // The timers start a minute or two after a deploy, so give a fresh server time.
  if (sv.production && age(sv.startedAt) > 20 * 60_000) {
    if (age(sv.emailsRanAt) > 30 * 60_000) broken.push("The timer that sends emails has stopped.");
    else if (age(sv.emailsFinishedAt) > 2 * HOUR && age(sv.startedAt) > 2 * HOUR) broken.push("The timer that sends emails keeps crashing.");
    if (age(sv.remindersRanAt) > 7 * HOUR) broken.push("The timer that sends restring reminders has stopped.");
    else if (age(sv.remindersFinishedAt) > 13 * HOUR && age(sv.startedAt) > 13 * HOUR) broken.push("Restring reminders keep crashing.");
  }
  if (broken.length + worth.length === emailBefore) fine.push(`Emails work. Last one went out ${agoText(e.lastSentAt, now)}.`);

  // ── Keys the product needs ──
  if (!s.ready.ai) broken.push("The string finder has no AI key, so it can't give full answers.");
  if (!s.ready.payments) worth.push("Payments aren't set up: a Stripe key is missing.");

  // ── Did people stop? ──
  for (const [key, name] of [["signups", "sign-ups"], ["setups", "string finder results"], ["rackets", "saved rackets"]]) {
    const usual = wentQuiet(s.days, key, 3);
    if (usual) worth.push(`No ${name} in 3 days. About ${usual} is normal. The page may be broken.`);
  }
  const last = s.days[0];
  const before = s.days.slice(1, 8);
  fine.push(`Last 24 hours: ${plural(last.signups, "sign-up")}, ${plural(last.setups, "string finder result")}, ${plural(last.rackets, "saved racket")}.`);
  if (last.unsubscribes >= 3 && last.unsubscribes > 2 * before.reduce((n, d) => n + d.unsubscribes, 0)) worth.push(`${last.unsubscribes} people unsubscribed in the last 24 hours. That's a lot for us.`);
  fine.push(`Reminders on: ${s.totals.remindersOn} of ${plural(s.totals.withRacket, "player")} with a racket.`);
  return finish(seen, { broken, worth, fine, blind: null });
}

function finish(seen, r) {
  const level = r.broken.length ? "broken" : r.blind ? "blind" : r.worth.length ? "look" : "fine";
  return { level, at: seen.now, ...r };
}

export function report(r) {
  const head = {
    broken: `BROKEN: ${plural(r.broken.length, "thing")} to fix`,
    blind: "I couldn't check everything",
    look: `Working, ${plural(r.worth.length, "thing")} worth a look`,
    fine: "All good",
  }[r.level];
  const out = [`**10IS, ${day(r.at)}: ${head}**`, ""];
  const list = (title, items) => items.length && out.push(title, ...items.map((x) => `- ${x}`), "");
  list("Broken", r.broken);
  if (r.blind) out.push("Couldn't check", `- Emails and sign-ups: ${r.blind}.`, "");
  list("Worth a look", r.worth);
  list("Fine", r.fine);
  return out.join("\n").trim();
}

export const exitCode = (level) => ({ broken: 1, blind: 3 })[level] ?? 0;

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = judge(await look());
  console.log(report(result));
  process.exitCode = exitCode(result.level);
}

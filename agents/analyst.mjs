// The Analyst: this week next to last week, with a plain warning when a change is too small to mean anything.
// Run: node agents/analyst.mjs   Exit code 0 = report made, 3 = couldn't read the numbers. It only reads.
import { pathToFileURL } from "node:url";
import { day, getStatus, plural } from "./lib.mjs";

const ROWS = [
  ["signups", "Sign-ups"],
  ["setups", "String finder results"],
  ["rackets", "Rackets saved"],
  ["restrings", "Restrings logged"],
  ["bookings", "Bookings"],
  ["unsubscribes", "Unsubscribes"],
];

/**
 * Is this week different from last week, or is it luck? Counts like these wobble by about their
 * square root, so a change has to be twice that wobble before we call it real.
 */
export function readChange(now, before) {
  const diff = now - before;
  if (!diff) return "same";
  if (Math.abs(diff) < 2 * Math.sqrt(now + before)) return "too small to tell";
  return diff > 0 ? "up" : "down";
}

export function report(s) {
  const [w, p] = s.weeks;
  const earlier = s.weeks.slice(1);
  const t = s.totals;
  const share = (a, b) => (b ? ` (${Math.round((100 * a) / b)}%)` : "");
  const lines = [`**10IS numbers, week to ${day(s.at)}**`, "", "| | This week | Week before | Usual week | Change |", "|---|---|---|---|---|"];
  for (const [key, name] of ROWS) {
    const usual = earlier.reduce((n, x) => n + x[key], 0) / earlier.length;
    lines.push(`| ${name} | ${w[key]} | ${p[key]} | ${usual < 10 ? Number(usual.toFixed(1)) : Math.round(usual)} | ${readChange(w[key], p[key])} |`);
  }
  lines.push(
    "",
    "Where everyone is now",
    `- ${plural(t.accounts, "account")}, ${t.optedIn} opted in to emails.`,
    `- ${t.withRacket}${share(t.withRacket, t.accounts)} saved a racket.`,
    `- ${t.remindersOn}${share(t.remindersOn, t.withRacket)} of those have reminders on.`,
    `- ${plural(t.shops, "shop")}, ${t.paying} paying, $${(t.mrrCents / 100).toFixed(2)} a month.`,
  );
  if (s.remindersEmail.sent) lines.push(`- Reminders email: ${s.remindersEmail.turnedOn} of ${s.remindersEmail.sent} turned reminders on.`);
  const real = ROWS.filter(([key]) => ["up", "down"].includes(readChange(w[key], p[key]))).map(([, name]) => name.toLowerCase());
  lines.push("", real.length ? `Changes big enough to trust: ${real.join(", ")}.` : "No change this week is big enough to trust.");
  return lines.join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { status, why } = await getStatus();
  if (status) console.log(report(status));
  else {
    console.log(`**10IS numbers: I couldn't read them**\n\n- ${why}.`);
    process.exitCode = 3;
  }
}

import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getApp, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { emailEvents, emailSends, savedRackets, users } from "../shared/schema";
import { ADMIN_EMAIL } from "../server/auth";
import { lastEmailSentAt, runEmailCheck } from "../server/ops/email-check";
import { pulse } from "../server/ops/pulse";
import { resendSender, type OutgoingEmail } from "../server/email/send";
// @ts-expect-error plain JavaScript, so a cloud run needs no install
import { exitCode, judge, report } from "../agents/watchman.mjs";
// @ts-expect-error plain JavaScript
import { readChange, report as weekly } from "../agents/analyst.mjs";

const HOUR = 3_600_000;
const TOKEN = "t".repeat(40);
const keep = { ...process.env };
beforeAll(async () => void (await getApp()));
afterEach(() => {
  for (const k of ["OPS_READ_TOKEN", "OPS_EMAIL_CHECK"]) delete process.env[k];
  Object.assign(process.env, keep);
});

describe("the status page for agents", () => {
  const read = async (auth?: string) => {
    const r = request(await getApp()).get("/api/ops/status");
    return auth === undefined ? r : r.set("Authorization", auth);
  };

  it("doesn't exist without a good token, and refuses a wrong one", async () => {
    expect((await read(`Bearer ${TOKEN}`)).status).toBe(404);
    process.env.OPS_READ_TOKEN = "short";
    expect((await read("Bearer short")).status).toBe(404);
    process.env.OPS_READ_TOKEN = TOKEN;
    for (const bad of [undefined, "", "Bearer ", TOKEN, `Bearer ${TOKEN}x`]) expect((await read(bad)).status).toBe(401);
    expect((await read(`Bearer ${TOKEN}`)).status).toBe(200);
  });

  it("opens nothing else", async () => {
    process.env.OPS_READ_TOKEN = TOKEN;
    const app = await getApp();
    expect((await request(app).get("/api/admin/cc/overview").set("Authorization", `Bearer ${TOKEN}`)).status).toBe(401);
    expect((await request(app).post("/api/cron/emails").set("Authorization", `Bearer ${TOKEN}`)).status).toBe(401);
    expect((await request(app).post("/api/ops/status").set("Authorization", `Bearer ${TOKEN}`)).status).toBe(404);
  });

  it("holds only times, counts and yes/no", async () => {
    process.env.OPS_READ_TOKEN = TOKEN;
    const p = await signUp({ emailMarketing: true });
    await db.insert(savedRackets).values({ userId: p.user.id, nickname: "Secret Nickname" });
    await db.insert(emailSends).values({ userId: p.user.id, kind: "welcome", template: "w", dedupeKey: `ops-test/${p.user.id}`, status: "failed", attempts: 3, error: `Resend 403: ${p.email}` });
    const { body } = await read(`Bearer ${TOKEN}`);
    const walk = (v: unknown, path: string): void => {
      if (v && typeof v === "object") return Object.entries(v).forEach(([k, x]) => walk(x, `${path}.${k}`));
      const okay = v === null || typeof v === "number" || typeof v === "boolean" || (typeof v === "string" && /^\d{4}-\d\d-\d\dT[\d:.]+Z$/.test(v));
      expect(okay, `${path} = ${String(v)}`).toBe(true);
    };
    walk(body, "status");
    expect(body.email.failedLastDay).toBeGreaterThanOrEqual(1);
    expect(body.email.gaveUpLastWeek).toBeGreaterThanOrEqual(1);
    expect(body.days[0].signups).toBeGreaterThanOrEqual(1);
    expect(body.days).toHaveLength(15);
    expect(body.weeks[0].rackets).toBeGreaterThanOrEqual(1);
  });
});

describe("the daily email check", () => {
  const box = () => {
    const sent: OutgoingEmail[] = [];
    return { sent, send: async (e: OutgoingEmail) => (sent.push(e), { id: "re_1" }) };
  };
  // 9am in New York, years away from any other test's emails.
  const at = (day: string, hour = "14") => new Date(`2031-${day}T${hour}:00:00Z`);
  beforeEach(async () => {
    process.env.OPS_EMAIL_CHECK = "1";
    await storage.ensureAdmin(ADMIN_EMAIL);
  });

  it("is off by default, and off without a sender", async () => {
    delete process.env.OPS_EMAIL_CHECK;
    const b = box();
    expect(await runEmailCheck({ now: at("01-05"), send: b.send })).toBe("off");
    process.env.OPS_EMAIL_CHECK = "1";
    expect(await runEmailCheck({ now: at("01-05"), send: null })).toBe("off");
    expect(b.sent).toHaveLength(0);
  });

  it("goes only to our own address, once a day, and not at night", async () => {
    const b = box();
    expect(await runEmailCheck({ now: at("01-06", "08"), send: b.send })).toBe("too-early");
    expect(await runEmailCheck({ now: at("01-06"), send: b.send })).toBe("sent");
    expect(await runEmailCheck({ now: at("01-06", "15"), send: b.send })).toBe("not-needed");
    expect(b.sent.map((e) => e.to)).toEqual([ADMIN_EMAIL]);
    expect((await lastEmailSentAt())!.getTime()).toBe(at("01-06").getTime());
  });

  it("stays quiet when another email went out", async () => {
    await db.insert(emailEvents).values({ email: "someone@example.com", kind: "sent", category: "reminders", createdAt: at("02-01", "10") });
    const b = box();
    expect(await runEmailCheck({ now: at("02-01"), send: b.send })).toBe("not-needed");
    expect(b.sent).toHaveLength(0);
  });

  it("records a failure, so the Watchman sees it", async () => {
    expect(await runEmailCheck({ now: at("03-01"), send: async () => Promise.reject(new Error("Resend 403")) })).toBe("failed");
    const [row] = await db.select().from(emailSends).where(eq(emailSends.dedupeKey, "ops-check/2031-03-01"));
    expect(row.status).toBe("failed");
  });

  it("never becomes a player's email", async () => {
    await db.update(users).set({ isAdmin: false }).where(eq(users.email, ADMIN_EMAIL));
    const b = box();
    expect(await runEmailCheck({ now: at("04-01"), send: b.send })).toBe("no-admin");
    expect(b.sent).toHaveLength(0);
    await db.update(users).set({ isAdmin: true }).where(eq(users.email, ADMIN_EMAIL));
  });

  it("the real sender notes failures and recoveries", async () => {
    const real = globalThis.fetch;
    const mail = { to: "x@example.com", subject: "s", text: "t", html: "h" };
    try {
      globalThis.fetch = async () => new Response("no", { status: 403 });
      await expect(resendSender(mail)).rejects.toThrow("403");
      expect(pulse.mail.failedInARow).toBe(1);
      globalThis.fetch = async () => new Response('{"id":"re_2"}', { status: 200 });
      await resendSender(mail);
      expect(pulse.mail.failedInARow).toBe(0);
    } finally {
      globalThis.fetch = real;
    }
  });
});

// ─── The Watchman's judgment: one good day, then everything that can go wrong ─

const now = "2027-01-12T12:30:00.000Z";
const back = (h: number) => new Date(new Date(now).getTime() - h * HOUR).toISOString();
const quiet = { signups: 0, setups: 0, rackets: 0, restrings: 0, bookings: 0, unsubscribes: 0 };
const page = (over = {}) => ({ status: 200, type: "text/html", body: '<title>10IS: strings</title><script src="/assets/index-a.js">', ms: 200, ...over });
function goodDay() {
  return {
    now,
    home: page(),
    script: "/assets/index-a.js" as string | null,
    code: page({ type: "text/javascript" }),
    setup: page(),
    search: page({ body: '[{"id":1}]' }),
    numbers: {
      why: null as string | null,
      code: 200,
      status: {
        at: now,
        server: { startedAt: back(50), production: true, emailsRanAt: back(0.05), emailsFinishedAt: back(0.05), remindersRanAt: back(3), remindersFinishedAt: back(3) },
        ready: { email: true, marketing: true, dailyEmailCheck: true, ai: true, payments: true },
        email: { lastSentAt: back(5) as string | null, lastFailedAt: null as string | null, failedInARow: 0, failedLastDay: 0, gaveUpLastWeek: 0, stuckLastWeek: 0, newPlayersWithoutWelcome: 0, weeklySentLast8Days: 30 },
        totals: { accounts: 58, optedIn: 39, withRacket: 30, remindersOn: 5, shops: 1, paying: 0, mrrCents: 0 },
        remindersEmail: { sent: 18, turnedOn: 5 },
        days: Array.from({ length: 15 }, () => ({ ...quiet, signups: 1 })),
        weeks: Array.from({ length: 6 }, () => ({ ...quiet, signups: 7 })),
      } as any,
    },
  };
}
type Seen = ReturnType<typeof goodDay>;
const after = (change: (s: Seen) => void) => {
  const s = goodDay();
  change(s);
  return judge(s) as { level: string; broken: string[]; worth: string[]; blind: string | null };
};

describe("the Watchman", () => {
  it("says all good on a good day, and says it out loud", () => {
    const r = after(() => {});
    expect(r).toMatchObject({ level: "fine", broken: [], worth: [], blind: null });
    expect(report(r)).toContain("All good");
    expect(exitCode(r.level)).toBe(0);
  });

  const breaks: Array<[string, (s: Seen) => void, RegExp]> = [
    ["the site is down", (s) => (s.home = { ...page(), status: 0, body: "", error: "couldn't connect" } as any), /site is down/],
    ["the site returns an error", (s) => (s.home.status = 502), /site is down: error 502/],
    ["another page is served", (s) => (s.home.body = "<title>Parked domain"), /isn't the 10IS page/],
    ["the app code is missing", (s) => (s.code.status = 404), /blank page/],
    ["the page has no app code", (s) => (s.script = null), /blank page/],
    ["the database is empty or down", (s) => (s.search.body = "[]"), /Racket search/],
    ["search returns junk", (s) => (s.search.body = "<html>"), /Racket search/],
    ["the numbers page crashes", (s) => (s.numbers = { status: null, why: "the status page answered with error 500", code: 500 }), /error 500/],
    ["every email fails, as in December", (s) => Object.assign(s.numbers.status.email, { failedLastDay: 3, lastSentAt: back(140) }), /Emails are failing.*6 days ago/],
    ["a failure nobody retried", (s) => Object.assign(s.numbers.status.email, { failedInARow: 4, lastFailedAt: back(1) }), /Emails are failing/],
    ["no email at all, not even the check", (s) => (s.numbers.status.email.lastSentAt = back(40)), /not even the daily check/],
    ["no email ever", (s) => Object.assign(s.numbers.status.email, { lastSentAt: null, failedLastDay: 1 }), /None has ever/],
    ["the email key is gone", (s) => (s.numbers.status.ready.email = false), /RESEND_API_KEY/],
    ["the email timer stopped", (s) => (s.numbers.status.server.emailsRanAt = back(2)), /timer that sends emails has stopped/],
    ["the email timer never started", (s) => (s.numbers.status.server.emailsRanAt = null), /timer that sends emails has stopped/],
    ["the email timer crashes every time", (s) => (s.numbers.status.server.emailsFinishedAt = back(9)), /keeps crashing/],
    ["the reminder timer stopped", (s) => (s.numbers.status.server.remindersRanAt = back(8)), /restring reminders has stopped/],
    ["the AI key is gone", (s) => (s.numbers.status.ready.ai = false), /no AI key/],
  ];
  it.each(breaks)("calls it broken when %s", (_name, change, words) => {
    const r = after(change);
    expect(r.level).toBe("broken");
    expect(r.broken.join("\n")).toMatch(words);
    expect(exitCode(r.level)).toBe(1);
    expect(report(r)).not.toContain("All good");
  });

  const looks: Array<[string, (s: Seen) => void, RegExp]> = [
    ["email can't be proven", (s) => ((s.numbers.status.email.lastSentAt = back(60)), (s.numbers.status.ready.dailyEmailCheck = false)), /Can't tell if email works/],
    ["email failed, then recovered", (s) => Object.assign(s.numbers.status.email, { failedLastDay: 1, lastFailedAt: back(9) }), /later ones went out/],
    ["one address is mistyped", (s) => Object.assign(s.numbers.status.email, { failedLastDay: 1, failedInARow: 3, lastFailedAt: back(1) }), /mistyped address/],
    ["sign-ups stop", (s) => (s.numbers.status.days = s.numbers.status.days.map((d: object, i: number) => ({ ...d, signups: i < 3 ? 0 : 3 }))), /No sign-ups in 3 days/],
    ["new people get no welcome", (s) => (s.numbers.status.email.newPlayersWithoutWelcome = 2), /2 new people never got/],
    ["the weekly email stops", (s) => (s.numbers.status.email.weeklySentLast8Days = 0), /No weekly email/],
    ["payments lose their key", (s) => (s.numbers.status.ready.payments = false), /Stripe key/],
    ["the site is slow", (s) => (s.home.ms = 9000), /9\.0 seconds/],
    ["people leave", (s) => (s.numbers.status.days[0].unsubscribes = 4), /4 people unsubscribed/],
  ];
  it.each(looks)("points it out when %s", (_name, change, words) => {
    const r = after(change);
    expect(r.level).toBe("look");
    expect(r.worth.join("\n")).toMatch(words);
  });

  it("never says all good when it couldn't see", () => {
    for (const code of [401, 404]) {
      const r = after((s) => (s.numbers = { status: null, why: "the status page refused the token", code }));
      expect(r.level).toBe("blind");
      expect(exitCode(r.level)).toBe(3);
      expect(report(r)).not.toContain("All good");
    }
  });

  it("doesn't cry wolf over a quiet week or a fresh deploy", () => {
    expect(after((s) => (s.numbers.status.days = s.numbers.status.days.map((d: object, i: number) => ({ ...d, signups: i < 3 ? 0 : 1 })))).level).toBe("fine");
    expect(after((s) => Object.assign(s.numbers.status.server, { startedAt: back(0.02), emailsRanAt: null, emailsFinishedAt: null, remindersRanAt: null, remindersFinishedAt: null })).level).toBe("fine");
  });
});

describe("the Analyst", () => {
  it("only calls a change real when it's bigger than luck", () => {
    expect(readChange(3, 3)).toBe("same");
    expect(readChange(3, 1)).toBe("too small to tell");
    expect(readChange(0, 3)).toBe("too small to tell");
    expect(readChange(20, 5)).toBe("up");
    expect(readChange(2, 20)).toBe("down");
  });

  it("reports the week, and survives having no data", () => {
    const s = goodDay().numbers.status;
    expect(weekly(s)).toContain("Reminders email: 5 of 18 turned reminders on.");
    s.totals = { accounts: 0, optedIn: 0, withRacket: 0, remindersOn: 0, shops: 0, paying: 0, mrrCents: 0 };
    s.weeks = s.weeks.map(() => quiet);
    s.remindersEmail = { sent: 0, turnedOn: 0 };
    expect(weekly(s)).toContain("No change this week is big enough to trust.");
    expect(weekly(s)).not.toMatch(/NaN|Infinity|undefined/);
  });
});

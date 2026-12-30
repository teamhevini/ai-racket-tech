import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { fakeStore, getApp, makeShop, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { bookings, discountCodes, emailSends, users } from "../shared/schema";
import { dueStep, runEmailProgram, runWeeklyEmail, runWelcomeSeries, weeklySlot, WELCOME_STEPS } from "../server/email/program";
import { unsubscribeToken } from "../server/email";
import type { OutgoingEmail } from "../server/email/send";
import { previewEmails } from "../server/email/previews";
import { resendSender } from "../server/email/send";

const DAY = 86_400_000;
const HOUR = 3_600_000;

function inbox() {
  const sent: OutgoingEmail[] = [];
  const send = async (e: OutgoingEmail) => {
    sent.push(e);
    return { id: `re_${sent.length}` };
  };
  return { sent, send, to: (email: string) => sent.filter((e) => e.to === email) };
}

const everyone = () => true;

/** Shops are made through signUp() without the tips box ticked; tick it for them. */
async function optIn(userId: number) {
  await db.update(users).set({ emailMarketing: true }).where(eq(users.id, userId));
}

async function setJoined(userId: number, at: Date) {
  await db.update(users).set({ createdAt: at }).where(eq(users.id, userId));
}

describe("welcome series timing", () => {
  const joined = new Date("2026-12-02T10:00:00Z");
  const at = (days: number) => new Date(joined.getTime() + days * DAY);

  it("sends each step on its day, in order", () => {
    expect(dueStep("player", joined, at(0), new Set())?.id).toBe("player-welcome");
    expect(dueStep("player", joined, at(1), new Set(["player-welcome"]))).toBeNull();
    expect(dueStep("player", joined, at(2), new Set(["player-welcome"]))?.id).toBe("player-add-racket");
    expect(dueStep("player", joined, at(5.5), new Set(["player-welcome", "player-add-racket"]))?.id).toBe("player-reminders");
    expect(dueStep("player", joined, at(11), new Set(["player-welcome", "player-add-racket", "player-reminders"]))?.id).toBe("player-stringer");
    expect(dueStep("stringer", joined, at(0), new Set())?.id).toBe("stringer-welcome");
  });

  it("drops a step whose window passed instead of bunching emails up", () => {
    // Server was down for a week: the day-2 step is gone, the day-5 step is still in its window.
    expect(dueStep("player", joined, at(6), new Set(["player-welcome"]))?.id).toBe("player-reminders");
    // After the series ends nothing is due.
    expect(dueStep("player", joined, at(20), new Set())).toBeNull();
  });

  it("covers two weeks, with players and stringers getting different emails", () => {
    for (const steps of Object.values(WELCOME_STEPS)) {
      expect(steps[0].day).toBe(0);
      expect(steps.at(-1)!.day).toBeLessThanOrEqual(14);
      expect(steps.length).toBeGreaterThanOrEqual(3);
    }
    const ids = (a: "player" | "stringer") => WELCOME_STEPS[a].map((s) => s.id);
    expect(ids("player").some((id) => ids("stringer").includes(id))).toBe(false);
  });
});

describe("welcome series", () => {
  it("welcomes a new player once, with their own live hevini.com code", async () => {
    await getApp();
    const { user, email } = await signUp({ emailMarketing: true });
    const box = inbox();
    const store = fakeStore();
    const now = new Date(user.createdAt!.getTime() + 60_000);
    await runWelcomeSeries({ send: box.send, now, store, deliverable: everyone, codeWaitMs: 0 });

    const mine = box.to(email);
    expect(mine).toHaveLength(1);
    expect(mine[0].subject).toBe("Welcome to 10IS, Test");
    const [code] = await db.select().from(discountCodes).where(eq(discountCodes.userId, user.id));
    expect(code.code).toMatch(/^10IS-[A-HJ-NP-Z2-9]{6}$/);
    expect(code.status).toBe("live");
    expect(store.added.has(code.code)).toBe(true);
    expect(mine[0].html).toContain(code.code);
    expect(mine[0].text).toContain(code.code);
    expect(mine[0].html).toContain(`hevini.com/discount/${code.code}`);
    expect(mine[0].idempotencyKey).toBe(`10is.app/welcome/${user.id}/player-welcome`);
    expect(mine[0].headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(mine[0].headers?.["List-Unsubscribe"]).toMatch(/^<https?:\/\/.+\/api\/email\/unsubscribe\/one-click\?token=.+>$/);

    // Running again, even from two places at once, never sends it twice.
    await Promise.all([
      runWelcomeSeries({ send: box.send, now, store, deliverable: everyone, codeWaitMs: 0 }),
      runWelcomeSeries({ send: box.send, now, store, deliverable: everyone, codeWaitMs: 0 }),
    ]);
    expect(box.to(email)).toHaveLength(1);
  });

  it("gives every member a different code", async () => {
    const a = await signUp({ emailMarketing: true });
    const b = await signUp({ emailMarketing: true });
    const store = fakeStore();
    const box = inbox();
    await runWelcomeSeries({ send: box.send, now: new Date(Date.now() + 60_000), store, deliverable: everyone, codeWaitMs: 0 });
    const codes = await db.select().from(discountCodes);
    const ca = codes.find((c) => c.userId === a.user.id)!;
    const cb = codes.find((c) => c.userId === b.user.id)!;
    expect(ca.code).not.toBe(cb.code);
    expect(new Set(codes.map((c) => c.code)).size).toBe(codes.length);
  });

  it("follows up over two weeks, skipping steps the player already did", async () => {
    const { agent, user, email } = await signUp({ emailMarketing: true });
    const box = inbox();
    const store = fakeStore();
    const t0 = user.createdAt!.getTime();
    const run = (days: number) => runWelcomeSeries({ send: box.send, now: new Date(t0 + days * DAY + 60_000), store, deliverable: everyone, codeWaitMs: 0 });

    await run(0);
    await run(1);
    expect(box.to(email).map((e) => e.subject)).toEqual(["Welcome to 10IS, Test"]);

    await run(2);
    expect(box.to(email).at(-1)!.subject).toBe("Which racket are you playing?");
    // A second run the same day sends nothing new.
    await run(2.1);
    expect(box.to(email)).toHaveLength(2);

    // They add a racket and log a restring with reminders on: the reminders email is skipped.
    const racket = (await agent.post("/api/bag/rackets").send({ nickname: "Match racket" })).body;
    await agent.post(`/api/bag/rackets/${racket.id}/jobs`).send({ strungAt: new Date().toISOString() });
    await agent.patch("/api/account/notifications").send({ reminderEnabled: true });
    await run(5);
    expect(box.to(email)).toHaveLength(2);
    const [skip] = await db.select().from(emailSends).where(eq(emailSends.dedupeKey, `welcome/${user.id}/player-reminders`));
    expect(skip.status).toBe("skipped");

    await run(11);
    const last = box.to(email).at(-1)!;
    expect(last.subject).toBe("Your stringer, two taps away");
    // The last email reminds them of their live code.
    const [code] = await db.select().from(discountCodes).where(eq(discountCodes.userId, user.id));
    expect(last.text).toContain(code.code);

    await run(13);
    await run(16);
    expect(box.to(email)).toHaveLength(3);
  });

  it("gives stringers the stringer series", async () => {
    const owner = await makeShop({ name: "Baseline Strings" });
    await optIn(owner.user.id);
    const box = inbox();
    await runWelcomeSeries({ send: box.send, now: new Date(owner.user.createdAt!.getTime() + 60_000), store: fakeStore(), deliverable: everyone, codeWaitMs: 0 });
    const [mail] = box.to(owner.email);
    expect(mail.subject).toBe("Welcome to 10IS, Test. Let's fill your queue");
    expect(mail.html).toContain("Open my shop");

    // A stringer who signed up from "list your shop" but hasn't made the shop yet.
    const app = await getApp();
    const agent = request.agent(app);
    const signupEmail = `stringer${Date.now()}@example.com`;
    await agent
      .post("/api/auth/signup")
      .set("X-Forwarded-For", "10.200.0.1")
      .send({ email: signupEmail, password: "correct-horse", firstName: "Sam", lastName: "Gut", intent: "stringer", emailMarketing: true });
    const sam = (await storage.getUserByEmail(signupEmail))!;
    expect(sam.signupIntent).toBe("stringer");
    await runWelcomeSeries({ send: box.send, now: new Date(sam.createdAt!.getTime() + 60_000), store: fakeStore(), deliverable: everyone, codeWaitMs: 0 });
    expect(box.to(signupEmail)[0].html).toContain("Set up my shop");
  });

  it("never sends both welcomes when a player opens a shop right after signing up", async () => {
    const p = await signUp({ emailMarketing: true });
    const box = inbox();
    const t0 = p.user.createdAt!.getTime();
    await runWelcomeSeries({ send: box.send, now: new Date(t0 + 60_000), store: null, deliverable: everyone });
    expect(box.to(p.email).map((e) => e.subject)).toEqual(["Welcome to 10IS, Test"]);
    await p.agent.post("/api/shop").send({ name: `Flip Strings ${t0}`, city: "Testville", labourCents: 2000, rushCents: 1000, turnaroundHours: 24 });
    await runWelcomeSeries({ send: box.send, now: new Date(t0 + 5 * 60_000), store: null, deliverable: everyone });
    expect(box.to(p.email)).toHaveLength(1);
    // From day 2 they're on the stringer series.
    await runWelcomeSeries({ send: box.send, now: new Date(t0 + 2 * DAY + 60_000), store: null, deliverable: everyone });
    expect(box.to(p.email).at(-1)!.subject).toBe("Put your booking link where players look");
  });

  it("leaves out brand managers, people who joined before the programme, and anyone who didn't ask for tips", async () => {
    const box = inbox();
    const brandUser = await signUp({ emailMarketing: true });
    await db.update(users).set({ signupIntent: "brand" }).where(eq(users.id, brandUser.user.id));
    const old = await signUp({ emailMarketing: true });
    await setJoined(old.user.id, new Date("2026-11-20T10:00:00Z"));
    const opted = await signUp({ emailMarketing: false });
    const gone = await signUp({ emailMarketing: true });
    await db.update(users).set({ unsubscribedAt: new Date() }).where(eq(users.id, gone.user.id));
    await runWelcomeSeries({ send: box.send, now: new Date(Date.now() + 60_000), store: fakeStore(), deliverable: everyone, codeWaitMs: 0 });
    expect(box.to(brandUser.email)).toHaveLength(0);
    expect(box.to(old.email)).toHaveLength(0);
    expect(box.to(opted.email)).toHaveLength(0);
    expect(box.to(gone.email)).toHaveLength(0);
  });

  it("never emails a code before it works at checkout, and doesn't hold the welcome forever", async () => {
    const { user, email } = await signUp({ emailMarketing: true });
    const box = inbox();
    const slow = fakeStore({ live: false });
    const t0 = user.createdAt!.getTime();
    const r = await runWelcomeSeries({ send: box.send, now: new Date(t0 + 60_000), store: slow, deliverable: everyone, codeWaitMs: 0 });
    expect(r.waitingForCode).toBeGreaterThan(0);
    expect(box.to(email)).toHaveLength(0);

    await runWelcomeSeries({ send: box.send, now: new Date(t0 + 61 * 60_000), store: slow, deliverable: everyone, codeWaitMs: 0 });
    const [mail] = box.to(email);
    expect(mail.subject).toBe("Welcome to 10IS, Test");
    const [code] = await db.select().from(discountCodes).where(eq(discountCodes.userId, user.id));
    expect(mail.html).not.toContain(code.code);
  });

  it("retries a failed send later, and still only delivers once", async () => {
    const { user, email } = await signUp({ emailMarketing: true });
    const box = inbox();
    let fail = true;
    const flaky = async (e: OutgoingEmail) => {
      if (fail) throw new Error("Resend 500");
      return box.send(e);
    };
    const t0 = user.createdAt!.getTime();
    const opts = { store: null, deliverable: everyone } as const;
    await runWelcomeSeries({ ...opts, send: flaky, now: new Date(t0 + 60_000) });
    const [row] = await db.select().from(emailSends).where(eq(emailSends.dedupeKey, `welcome/${user.id}/player-welcome`));
    expect(row.status).toBe("failed");

    fail = false;
    await runWelcomeSeries({ ...opts, send: flaky, now: new Date(t0 + 5 * 60_000) });
    expect(box.to(email)).toHaveLength(0); // too soon to retry
    await runWelcomeSeries({ ...opts, send: flaky, now: new Date(t0 + 20 * 60_000) });
    await runWelcomeSeries({ ...opts, send: flaky, now: new Date(t0 + 40 * 60_000) });
    expect(box.to(email)).toHaveLength(1);
    const [after] = await db.select().from(emailSends).where(eq(emailSends.id, row.id));
    expect(after.status).toBe("sent");
    expect(after.attempts).toBe(2);
  });

  it("recovers an email whose send died mid-way, using the same idempotency key", async () => {
    const { user, email } = await signUp({ emailMarketing: true });
    const t0 = user.createdAt!.getTime();
    // A previous server claimed the welcome and crashed before recording the result.
    await db.insert(emailSends).values({
      userId: user.id,
      kind: "welcome",
      template: "player-welcome",
      dedupeKey: `welcome/${user.id}/player-welcome`,
      status: "sending",
      attempts: 1,
      createdAt: new Date(t0 + 60_000),
      updatedAt: new Date(t0 + 60_000),
    });
    const box = inbox();
    await runWelcomeSeries({ send: box.send, now: new Date(t0 + 10 * 60_000), store: null, deliverable: everyone });
    expect(box.to(email)).toHaveLength(0); // might still be in flight
    await runWelcomeSeries({ send: box.send, now: new Date(t0 + 45 * 60_000), store: null, deliverable: everyone });
    expect(box.to(email)).toHaveLength(1);
    expect(box.to(email)[0].idempotencyKey).toBe(`10is.app/welcome/${user.id}/player-welcome`);
  });

  it("dry-runs without Resend: nothing recorded, so the emails still go out once it's set up", async () => {
    const { user, email } = await signUp({ emailMarketing: true });
    const now = new Date(user.createdAt!.getTime() + 60_000);
    await runWelcomeSeries({ send: null, now, store: null, deliverable: everyone });
    expect(await db.select().from(emailSends).where(eq(emailSends.userId, user.id))).toHaveLength(0);
    const box = inbox();
    await runWelcomeSeries({ send: box.send, now, store: null, deliverable: everyone });
    expect(box.to(email)).toHaveLength(1);
  });

  it("never mails addresses that can't receive email", async () => {
    const { user, email } = await signUp({ emailMarketing: true }); // @example.com
    const box = inbox();
    await runWelcomeSeries({ send: box.send, now: new Date(user.createdAt!.getTime() + 60_000), store: null });
    expect(box.to(email)).toHaveLength(0);
  });
});

describe("weekly email", () => {
  // Thursday 3 December 2026, 9am in New York.
  const thursday = new Date("2026-12-03T14:00:00Z");
  // These players "joined" in November; count them as having agreed to the current sign-up wording.
  beforeAll(() => {
    process.env.WEEKLY_CONSENT_FROM = "2026-01-01T00:00:00Z";
  });
  afterAll(() => {
    delete process.env.WEEKLY_CONSENT_FROM;
  });

  it("goes out on the set day and hour", () => {
    expect(weeklySlot(thursday)).toMatchObject({ due: true, key: "2026-12-03" });
    expect(weeklySlot(new Date("2026-12-03T12:00:00Z")).due).toBe(false); // 7am in New York
    expect(weeklySlot(new Date("2026-12-02T14:00:00Z")).due).toBe(false); // Wednesday
    expect(weeklySlot(new Date("2026-12-04T04:00:00Z")).due).toBe(true); // 11pm Thursday in New York
    expect(weeklySlot(new Date("2026-12-04T06:00:00Z")).due).toBe(false); // already Friday there
  });

  async function player(opts: { daysSinceStrung: number; interval?: number }) {
    const p = await signUp({ emailMarketing: true });
    await setJoined(p.user.id, new Date("2026-11-01T10:00:00Z"));
    const racket = (await p.agent.post("/api/bag/rackets").send({ nickname: "Match racket", brand: "Babolat", model: "Pure Aero", restringIntervalDays: opts.interval ?? 14 })).body;
    await p.agent
      .post(`/api/bag/rackets/${racket.id}/jobs`)
      .send({ strungAt: new Date(thursday.getTime() - opts.daysSinceStrung * DAY).toISOString(), mains: "RPM Blast" });
    return { ...p, racket };
  }

  it("tells a player about their string health and what's due, once a week", async () => {
    const due = await player({ daysSinceStrung: 20 });
    const box = inbox();
    await runWeeklyEmail({ send: box.send, now: thursday, deliverable: everyone, store: null });
    const [mail] = box.to(due.email);
    expect(mail.subject).toBe("Match racket is 6 days overdue");
    expect(mail.html).toContain("Match racket");
    expect(mail.html).toContain("Babolat Pure Aero");
    expect(mail.text).toContain("6 days overdue");
    expect(mail.idempotencyKey).toBe(`10is.app/weekly/${due.user.id}/2026-12-03`);
    expect(mail.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");

    await runWeeklyEmail({ send: box.send, now: new Date(thursday.getTime() + HOUR), deliverable: everyone, store: null });
    expect(box.to(due.email)).toHaveLength(1);
    // Next week is a new email.
    await runWeeklyEmail({ send: box.send, now: new Date(thursday.getTime() + 7 * DAY), deliverable: everyone, store: null });
    expect(box.to(due.email)).toHaveLength(2);
  });

  it("skips people with nothing worth saying", async () => {
    const fresh = await player({ daysSinceStrung: 1, interval: 60 });
    const empty = await signUp({ emailMarketing: true });
    await setJoined(empty.user.id, new Date("2026-11-01T10:00:00Z"));
    const longGone = await player({ daysSinceStrung: 200, interval: 14 }); // overdue for months: likely retired
    const box = inbox();
    await runWeeklyEmail({ send: box.send, now: thursday, deliverable: everyone, store: null });
    expect(box.to(fresh.email)).toHaveLength(0);
    expect(box.to(empty.email)).toHaveLength(0);
    expect(box.to(longGone.email)).toHaveLength(0);
  });

  it("doesn't send it to people who only agreed to the old 'product news' wording", async () => {
    const early = await player({ daysSinceStrung: 20 });
    process.env.WEEKLY_CONSENT_FROM = "2026-12-03T00:00:00Z";
    try {
      const box = inbox();
      await runWeeklyEmail({ send: box.send, now: thursday, deliverable: everyone, store: null });
      expect(box.to(early.email)).toHaveLength(0);
    } finally {
      process.env.WEEKLY_CONSENT_FROM = "2026-01-01T00:00:00Z";
    }
  });

  it("does nothing on other days", async () => {
    const due = await player({ daysSinceStrung: 20 });
    const box = inbox();
    const r = await runWeeklyEmail({ send: box.send, now: new Date("2026-12-01T14:00:00Z"), deliverable: everyone, store: null });
    expect(r.due).toBe(false);
    expect(box.to(due.email)).toHaveLength(0);
  });

  it("respects switching tips off and a welcome email sent the same day", async () => {
    const off = await player({ daysSinceStrung: 20 });
    await off.agent.patch("/api/account/notifications").send({ emailMarketing: false });
    const busy = await player({ daysSinceStrung: 20 });
    await db.insert(emailSends).values({
      userId: busy.user.id,
      kind: "welcome",
      template: "player-reminders",
      dedupeKey: `welcome/${busy.user.id}/test`,
      status: "sent",
      createdAt: new Date(thursday.getTime() - 3 * HOUR),
      updatedAt: new Date(thursday.getTime() - 3 * HOUR),
    });
    const box = inbox();
    await runWeeklyEmail({ send: box.send, now: thursday, deliverable: everyone, store: null });
    expect(box.to(off.email)).toHaveLength(0);
    expect(box.to(busy.email)).toHaveLength(0);
  });

  it("gives a stringer their shop's numbers", async () => {
    const owner = await makeShop({ name: "Topspin Lab" });
    await optIn(owner.user.id);
    await setJoined(owner.user.id, new Date("2026-11-01T10:00:00Z"));
    const recent = new Date(thursday.getTime() - 2 * DAY);
    const base = { shopId: owner.shop.id, customerName: "Pat Jones", racketLabel: "Head Speed", dropOffAt: recent, dueAt: recent, createdAt: recent, updatedAt: recent };
    await db.insert(bookings).values([
      { ...base, status: "requested" },
      { ...base, status: "collected", priceCents: 3500 },
      { ...base, status: "ready", priceCents: 3000 },
    ]);
    const quiet = await makeShop({ name: "Quiet Strings" });
    await optIn(quiet.user.id);
    await setJoined(quiet.user.id, new Date("2026-11-01T10:00:00Z"));

    const box = inbox();
    await runWeeklyEmail({ send: box.send, now: thursday, deliverable: everyone, store: null });
    const [mail] = box.to(owner.email);
    expect(mail.subject).toBe("1 booking request waiting · Topspin Lab");
    expect(mail.text).toContain("new bookings: 3");
    expect(mail.text).toContain("jobs finished: 2");
    expect(mail.text).toContain("from finished jobs: $65");
    expect(box.to(quiet.email)).toHaveLength(0);
  });
});

describe("unsubscribe", () => {
  it("every marketing email carries a working one-click unsubscribe that stops the programme", async () => {
    const app = await getApp();
    const { user, email } = await signUp({ emailMarketing: true });
    const box = inbox();
    const t0 = user.createdAt!.getTime();
    await runWelcomeSeries({ send: box.send, now: new Date(t0 + 60_000), store: null, deliverable: everyone });
    const [mail] = box.to(email);
    expect(mail.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    const path = mail.headers!["List-Unsubscribe"].slice(1, -1).replace(/^https?:\/\/[^/]+/, "");
    // Gmail/Yahoo POST "List-Unsubscribe=One-Click" with no cookies.
    const res = await request(app).post(path).type("form").send("List-Unsubscribe=One-Click");
    expect(res.status).toBe(200);
    expect((await storage.getUserById(user.id))!.unsubscribedAt).not.toBeNull();
    // Nothing more goes out.
    await runWelcomeSeries({ send: box.send, now: new Date(t0 + 2 * DAY + 60_000), store: null, deliverable: everyone });
    expect(box.to(email)).toHaveLength(1);
  });

  it("the footer link opens the preferences page for this person, without logging in", async () => {
    const app = await getApp();
    const { user, email } = await signUp({ emailMarketing: true });
    const box = inbox();
    await runWelcomeSeries({ send: box.send, now: new Date(user.createdAt!.getTime() + 60_000), store: null, deliverable: everyone });
    const link = box.to(email)[0].text.match(/Unsubscribe: (\S+)/)![1];
    expect(link).toContain(`/unsubscribe?token=${encodeURIComponent(unsubscribeToken(email))}&c=marketing`);
    const status = await request(app).get(`/api/email/unsubscribe?token=${encodeURIComponent(unsubscribeToken(email))}`);
    expect(status.status).toBe(200);
    expect(status.body.categories.marketing).toBe(true);
    await request(app).post("/api/email/unsubscribe").send({ token: unsubscribeToken(email), category: "marketing" });
    expect((await storage.getUserById(user.id))!.emailMarketing).toBe(false);
  });

  it("restring reminders keep their own unsubscribe and log the send", async () => {
    const { runReminderJob } = await import("../server/reminder-mailer");
    const { agent, email } = await signUp();
    await agent.patch("/api/account/notifications").send({ reminderEnabled: true });
    const racket = (await agent.post("/api/bag/rackets").send({ nickname: "Backup", restringIntervalDays: 14 })).body;
    await agent.post(`/api/bag/rackets/${racket.id}/jobs`).send({ strungAt: new Date(Date.now() - 20 * DAY).toISOString(), mains: "RPM" });
    const box = inbox();
    await runReminderJob({ send: box.send });
    const [mail] = box.to(email);
    expect(mail.subject).toBe("Time to restring Backup");
    expect(mail.html).toContain("Backup");
    expect(mail.text).toContain("&c=reminders");
    expect(mail.headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(mail.idempotencyKey).toMatch(/^10is\.app\/reminder\//);
  });
});

describe("test sends", () => {
  it("sends every design to the admin who asked, and only to them", async () => {
    const app = await getApp();
    const { setSenderForTests } = await import("../server/email");
    const box = inbox();
    setSenderForTests(box.send);
    try {
      const player = await signUp();
      expect((await player.agent.post("/api/admin/emails/send-test")).status).toBe(403);
      const admin = await signUp();
      await db.update(users).set({ isAdmin: true }).where(eq(users.id, admin.user.id));
      const res = await admin.agent.post("/api/admin/emails/send-test");
      expect(res.status).toBe(200);
      expect(res.body.sent).toBe(previewEmails().length);
      expect(box.sent.every((e) => e.to === admin.email && e.subject.startsWith("[Test] "))).toBe(true);
      expect(box.sent).toHaveLength(previewEmails().length);
    } finally {
      setSenderForTests(null);
    }
    void app;
  });
});

describe("sending", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.EMAIL_FROM;
  });

  it("sends from hello@10is.app with replies to the same inbox", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return new Response(JSON.stringify({ id: "re_123" }), { status: 200, headers: { "Content-Type": "application/json" } });
    });
    const result = await resendSender({ to: "a@b.co", subject: "Hi", text: "t", html: "<p>t</p>", idempotencyKey: "welcome/1/player-welcome" });
    expect(result).toEqual({ id: "re_123" });
    const body = JSON.parse(String(calls[0].init.body));
    expect(body.from).toBe("10IS by Hevini <hello@10is.app>");
    expect(body.reply_to).toBe("hello@10is.app");
    expect((calls[0].init.headers as Record<string, string>)["Idempotency-Key"]).toBe("welcome/1/player-welcome");
  });

  it("every email renders cleanly, with escaped names and no gaps", () => {
    for (const { id, email } of previewEmails()) {
      for (const s of [email.subject, email.preheader, email.html, email.text]) {
        expect(s, id).not.toMatch(/undefined|\bnull\b|NaN|\[object/);
      }
      expect(email.html, id).toContain("hevini.com");
      // No settings link for someone who can't log in, or in the note to our own inbox.
      if (id !== "password-reset" && id !== "contact-request") expect(email.text, id).toContain("Email settings:");
      expect(email.html.length, id).toBeLessThan(90_000); // Gmail clips messages over ~102KB
    }
  });

  it("every email has the site's look: live-text logo, no serif, dark mode, one main button", () => {
    for (const locale of ["en", "es", "fr", "de"]) {
      for (const { id, email } of previewEmails(locale)) {
        const at = `${id} ${locale}`;
        expect(email.html, at).toContain('10<span class="t-mark"');
        expect(email.html, at).not.toMatch(/Instrument|Georgia|fonts\.googleapis|#D6F04A|#1F5E3D/i);
        expect(email.html, at).toContain("prefers-color-scheme:dark");
        // The note to our own inbox has nothing to press.
        expect(email.html.match(/<a [^>]*class="k-primary"/g)?.length ?? 0, at).toBe(id === "contact-request" ? 0 : 1);
        // Images are often blocked, so the only one is the bird beside the name.
        expect(email.html.match(/<img /g)?.length, at).toBe(1);
      }
    }
  });

  it("escapes anything a member typed", async () => {
    const { playerWelcome } = await import("../server/email/templates");
    const out = playerWelcome({ firstName: `<img src=x onerror=alert(1)>`, appUrl: "https://10is.app", joined: "2 December", code: null, member: null, heviniOpen: false });
    expect(out.html).not.toContain("<img src=x");
    expect(out.html).toContain("&lt;img");
  });

  it("the cron endpoint needs the secret, and marketing email waits for a postal address", async () => {
    const app = await getApp();
    expect((await request(app).post("/api/cron/emails")).status).toBe(401);
    process.env.CRON_SECRET = "s3cret";
    try {
      // No COMPANY_POSTAL_ADDRESS: US law says no marketing email, so the programme pauses.
      const paused = await request(app).post("/api/cron/emails").set("Authorization", "Bearer s3cret");
      expect(paused.status).toBe(200);
      expect(paused.body.paused).toBe(true);
      process.env.COMPANY_POSTAL_ADDRESS = "Hevini Sporting, 1 Court St, Testville, NY 10001";
      const res = await request(app).post("/api/cron/emails").set("Authorization", "Bearer s3cret");
      expect(res.status).toBe(200);
      expect(res.body.welcome.dryRun).toBe(true);
    } finally {
      delete process.env.CRON_SECRET;
      delete process.env.COMPANY_POSTAL_ADDRESS;
    }
    void runEmailProgram;
  });
});

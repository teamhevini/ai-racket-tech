import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getApp, makeShop, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { emailSends, savedRackets, stringJobs, users } from "../shared/schema";
import { recordEmailEvent, setSenderForTests } from "../server/email";
import { ASKED_FROM, nudgeStatus, runRemindersOn } from "../server/email/reminders-on";
import { recentlyMailed } from "../server/email/ledger";
import type { OutgoingEmail } from "../server/email/send";

const DAY = 86_400_000;
const everyone = () => true;
const now = new Date(ASKED_FROM.getTime() + 2 * DAY);

/** A player who saved a racket before the date was asked for. */
async function player(opts: { marketing?: boolean; saved?: Date; nickname?: string } = {}) {
  const p = await signUp({ emailMarketing: opts.marketing ?? true });
  const [racket] = await db
    .insert(savedRackets)
    .values({ userId: p.user.id, nickname: opts.nickname ?? "Pure Aero", createdAt: opts.saved ?? new Date(ASKED_FROM.getTime() - 5 * DAY) })
    .returning();
  return { ...p, racket };
}
const ready = async (id: number) => (await nudgeStatus({ now, deliverable: everyone })).ready.includes(id);
function inbox() {
  const sent: OutgoingEmail[] = [];
  return { sent, send: async (e: OutgoingEmail) => (sent.push(e), { id: `re_${sent.length}` }) };
}

describe("the one-off email to players whose reminders are off", () => {
  let address: string | undefined;
  beforeEach(async () => {
    await getApp();
    address = process.env.COMPANY_POSTAL_ADDRESS;
    process.env.COMPANY_POSTAL_ADDRESS = "1 Test St, Test City";
  });
  afterEach(() => {
    if (address === undefined) delete process.env.COMPANY_POSTAL_ADDRESS;
    else process.env.COMPANY_POSTAL_ADDRESS = address;
  });

  it("goes only to opted-in players with an old racket, no restring and reminders off", async () => {
    const yes = await player();
    expect(await ready(yes.user.id)).toBe(true);

    const noTips = await player({ marketing: false });
    const newRacket = await player({ saved: new Date(ASKED_FROM.getTime() + DAY) });
    const noRacket = await signUp({ emailMarketing: true });
    const on = await player();
    await storage.updateUser(on.user.id, { reminderEnabled: true });
    const logged = await player();
    await db.insert(stringJobs).values({ userId: logged.user.id, savedRacketId: logged.racket.id, strungAt: now });
    const oldDate = await player();
    await storage.updateUser(oldDate.user.id, { lastRestrungAt: now });
    const racketMuted = await player();
    await db.update(savedRackets).set({ reminderEnabled: false }).where(eq(savedRackets.id, racketMuted.racket.id));
    const saidNo = await player();
    await recordEmailEvent({ email: saidNo.email, userId: saidNo.user.id, kind: "unsubscribe", category: "reminders" });
    const gone = await player();
    await storage.updateUser(gone.user.id, { unsubscribedAt: now });
    const stringer = await makeShop();
    await db.update(users).set({ emailMarketing: true }).where(eq(users.id, stringer.user.id));
    await db.insert(savedRackets).values({ userId: stringer.user.id, nickname: "Blade", createdAt: new Date(ASKED_FROM.getTime() - DAY) });

    for (const [why, p] of Object.entries({ noTips, newRacket, noRacket, on, logged, oldDate, racketMuted, saidNo, gone, stringer })) {
      expect(await ready(p.user.id), why).toBe(false);
    }
    // example.com can't receive mail, so by default these test players are left out.
    expect((await nudgeStatus({ now })).ready).not.toContain(yes.user.id);
  });

  it("is a dry run unless given a sender, then sends once with their racket and one-click unsubscribe", async () => {
    const p = await player({ nickname: "My Blade" });
    expect((await runRemindersOn({ now, deliverable: everyone })).dryRun).toBe(true);
    expect(await ready(p.user.id)).toBe(true);

    const box = inbox();
    await runRemindersOn({ now, deliverable: everyone, send: box.send });
    const mine = box.sent.filter((e) => e.to === p.email);
    expect(mine).toHaveLength(1);
    expect(mine[0].subject).toBe("When did you last restring your Blade?");
    expect(mine[0].headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(mine[0].idempotencyKey).toContain(`reminders-on/${p.user.id}`);
    expect(mine[0].text).toContain("1 Test St");

    await runRemindersOn({ now: new Date(now.getTime() + 3 * DAY), deliverable: everyone, send: box.send });
    expect(box.sent.filter((e) => e.to === p.email)).toHaveLength(1);
    // It counts towards one marketing email a day.
    expect((await recentlyMailed([p.user.id], new Date(now.getTime() - 3_600_000))).has(p.user.id)).toBe(true);
    // And shows up as a result once they turn reminders on.
    const before = (await nudgeStatus({ now, deliverable: everyone })).turnedOn;
    await storage.updateUser(p.user.id, { reminderEnabled: true });
    expect((await nudgeStatus({ now, deliverable: everyone })).turnedOn).toBe(before + 1);
  });

  it("two presses at the same moment still send one email", async () => {
    const p = await player();
    const box = inbox();
    await Promise.all([1, 2].map(() => runRemindersOn({ now, deliverable: everyone, send: box.send })));
    expect(box.sent.filter((e) => e.to === p.email)).toHaveLength(1);
  });

  it("skips someone who unsubscribes while it's sending, and waits a day after another email", async () => {
    const first = await player();
    const second = await player();
    const waits = await player();
    await db.insert(emailSends).values({ userId: waits.user.id, kind: "weekly", template: "player-weekly", dedupeKey: `weekly/test/${waits.user.id}`, status: "sent", updatedAt: now });
    const sent: string[] = [];
    await runRemindersOn({
      now,
      deliverable: everyone,
      send: async (e) => {
        sent.push(e.to);
        const other = e.to === first.email ? second : e.to === second.email ? first : null;
        if (other) await storage.updateUser(other.user.id, { emailMarketing: false });
      },
    });
    expect(sent.filter((t) => t === first.email || t === second.email)).toHaveLength(1);
    expect(sent).not.toContain(waits.email);
  });

  it("won't go out without a postal address", async () => {
    delete process.env.COMPANY_POSTAL_ADDRESS;
    const p = await player();
    const box = inbox();
    await runRemindersOn({ now, deliverable: everyone, send: box.send });
    expect(box.sent.some((e) => e.to === p.email)).toBe(false);
  });

  it("the admin button is admin-only and stops if the number changed", async () => {
    const app = await getApp();
    const url = "/api/admin/emails/reminders-on";
    const p = await player();
    // An address that can receive mail, so the default filter counts it. Nothing leaves: the mailer is a stand-in.
    await db.update(users).set({ email: `nudge${p.user.id}@mail.10is-tests.com` }).where(eq(users.id, p.user.id));
    expect((await request(app).get(url)).status).toBe(401);
    expect((await p.agent.post(url).send({ expect: 1 })).status).toBe(403);
    const admin = await signUp();
    await db.update(users).set({ isAdmin: true }).where(eq(users.id, admin.user.id));
    const box = inbox();
    setSenderForTests(box.send);
    try {
      const status = (await admin.agent.get(url)).body;
      expect(status).toMatchObject({ blocked: null });
      expect(status.ready).toBeGreaterThanOrEqual(1);
      expect((await admin.agent.post(url).send({})).status).toBe(400);
      expect((await admin.agent.post(url).send({ expect: status.ready + 1 })).status).toBe(409);
      expect(box.sent).toHaveLength(0);
      const res = await admin.agent.post(url).send({ expect: status.ready });
      expect(res.body).toMatchObject({ sent: status.ready, failed: 0, dryRun: false });
      expect(box.sent).toHaveLength(status.ready);
    } finally {
      setSenderForTests(null);
    }
  });
});

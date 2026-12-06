import { describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { fakeStore, signUp } from "./helpers";
import { db } from "../server/db";
import { discountCodes } from "../shared/schema";
import { runWelcomeCodeCatchUp, runWelcomeSeries } from "../server/email/program";
import { previewEmails } from "../server/email/previews";
import type { OutgoingEmail } from "../server/email/send";

const DAY = 86_400_000;
const everyone = () => true;

function inbox() {
  const sent: OutgoingEmail[] = [];
  return { sent, send: async (e: OutgoingEmail) => (sent.push(e), { id: `re_${sent.length}` }) };
}
const welcomeCode = async (userId: number) =>
  (await db.select().from(discountCodes).where(and(eq(discountCodes.userId, userId), eq(discountCodes.kind, "welcome"))))[0];

/**
 * The "opening soon" page on hevini.com promises: join 10IS now, get $10 off your first order
 * the day the shop opens. These tests hold 10IS to that promise.
 */
describe("opening day: the $10 code for people who joined before hevini.com opened", () => {
  it("a sign-up from a month before opening gets their code pushed to Shopify and emailed on opening day, once", async () => {
    const { user, email } = await signUp({ emailMarketing: true });
    const box = inbox();
    // Joined while the store was closed: the welcome goes out without a code, and says one is coming.
    await runWelcomeSeries({ send: box.send, now: new Date(user.createdAt!.getTime() + 60_000), store: null, deliverable: everyone });
    const welcome = box.sent.find((e) => e.to === email)!;
    expect(welcome.text).toContain("Your own code arrives by email the day it opens");
    expect((await welcomeCode(user.id))?.status).toBe("pending");

    // A month later the shop opens (its Shopify settings go in).
    const store = fakeStore();
    const openingDay = new Date(user.createdAt!.getTime() + 30 * DAY);
    await runWelcomeCodeCatchUp({ send: box.send, now: openingDay, store, deliverable: everyone, codeWaitMs: 0 });
    const code = (await welcomeCode(user.id))!;
    expect(code.status).toBe("live");
    expect(store.works(code.code)).toBe(true);
    const opening = box.sent.filter((e) => e.to === email && e.subject.includes("hevini.com is open"));
    expect(opening).toHaveLength(1);
    expect(opening[0].text).toContain(code.code);
    expect(opening[0].text).toContain("$50");

    // Later runs don't send it again.
    await runWelcomeCodeCatchUp({ send: box.send, now: new Date(openingDay.getTime() + 2 * 3_600_000), store, deliverable: everyone, codeWaitMs: 0 });
    expect(box.sent.filter((e) => e.to === email && e.subject.includes("hevini.com is open"))).toHaveLength(1);
  });

  it("someone opted in with no code at all gets one made and sent", async () => {
    const { user, email } = await signUp({ emailMarketing: true });
    expect(await welcomeCode(user.id)).toBeUndefined();
    const box = inbox();
    await runWelcomeCodeCatchUp({ send: box.send, now: new Date(user.createdAt!.getTime() + 40 * DAY), store: fakeStore(), deliverable: everyone, codeWaitMs: 0 });
    const code = (await welcomeCode(user.id))!;
    expect(code.status).toBe("live");
    expect(box.sent.find((e) => e.to === email)?.text).toContain(code.code);
  });

  it("leaves out people who didn't ask for offers, paying members, and runs before the shop opens", async () => {
    const noTips = await signUp({ emailMarketing: false });
    const member = await signUp({ emailMarketing: true, tier: "pro" });
    const box = inbox();
    const later = new Date(Date.now() + 20 * DAY);
    // Shop still closed: nothing happens.
    const closed = await runWelcomeCodeCatchUp({ send: box.send, now: later, store: null, deliverable: everyone });
    expect(closed.created).toBe(0);
    await runWelcomeCodeCatchUp({ send: box.send, now: later, store: fakeStore(), deliverable: everyone, codeWaitMs: 0 });
    expect(await welcomeCode(noTips.user.id)).toBeUndefined();
    expect(await welcomeCode(member.user.id)).toBeUndefined();
    expect(box.sent.some((e) => e.to === noTips.email || e.to === member.email)).toBe(false);
  });

  it("someone whose welcome email already carried a working code isn't emailed again", async () => {
    const { user, email } = await signUp({ emailMarketing: true });
    const store = fakeStore();
    const box = inbox();
    await runWelcomeSeries({ send: box.send, now: new Date(user.createdAt!.getTime() + 60_000), store, deliverable: everyone, codeWaitMs: 0 });
    const code = (await welcomeCode(user.id))!;
    expect(code.status).toBe("live");
    expect(box.sent.find((e) => e.to === email)?.text).toContain(code.code);
    await runWelcomeCodeCatchUp({ send: box.send, now: new Date(user.createdAt!.getTime() + 2 * DAY), store, deliverable: everyone, codeWaitMs: 0 });
    expect(box.sent.filter((e) => e.to === email && e.subject.includes("hevini.com is open"))).toHaveLength(0);
  });

  it("waits a day rather than sending two marketing emails at once", async () => {
    const { user, email } = await signUp({ emailMarketing: true });
    const box = inbox();
    await runWelcomeSeries({ send: box.send, now: new Date(user.createdAt!.getTime() + 60_000), store: null, deliverable: everyone });
    // Opening day lands an hour after their welcome email.
    const store = fakeStore();
    const soon = new Date(user.createdAt!.getTime() + 2 * 3_600_000);
    const first = await runWelcomeCodeCatchUp({ send: box.send, now: soon, store, deliverable: everyone, codeWaitMs: 0 });
    expect(first.skipped).toBeGreaterThanOrEqual(1);
    expect(box.sent.filter((e) => e.to === email && e.subject.includes("hevini.com is open"))).toHaveLength(0);
    await runWelcomeCodeCatchUp({ send: box.send, now: new Date(soon.getTime() + DAY), store, deliverable: everyone, codeWaitMs: 0 });
    expect(box.sent.filter((e) => e.to === email && e.subject.includes("hevini.com is open"))).toHaveLength(1);
  });

  it("previews: the opening-day email and the before-opening welcome render cleanly", () => {
    const all = new Map(previewEmails().map((p) => [p.id, p.email]));
    expect(all.get("welcome-code")!.subject).toContain("hevini.com is open");
    expect(all.get("player-welcome-before-opening")!.text).toContain("arrives by email the day it opens");
    expect(all.get("player-welcome-before-opening")!.text).not.toContain("10IS-K7M4QX");
  });
});


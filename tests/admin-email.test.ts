import { beforeAll, describe, expect, it } from "vitest";
import { and, eq, gte, inArray, isNotNull, lt, sql } from "drizzle-orm";
import { getApp, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { emailEvents } from "../shared/schema";
import { invalidateFacts } from "../server/admin/facts";
import { resolveRange } from "../shared/admin-range";
import { unsubscribeToken, verifyUnsubscribeToken } from "../server/email";

type Agent = Awaited<ReturnType<typeof signUp>>["agent"];
let admin: Agent;
const DAY = 86_400_000;
const ago = (d: number) => new Date(Date.now() - d * DAY);
const card = (cards: Array<{ key: string; value: number; prev: number | null }>, key: string) => cards.find((c) => c.key === key)!;

let subscriber: Awaited<ReturnType<typeof signUp>>;
let leaver: Awaited<ReturnType<typeof signUp>>;
let reminderOnly: Awaited<ReturnType<typeof signUp>>;

beforeAll(async () => {
  await getApp();
  const a = await signUp();
  await storage.updateUser(a.user.id, { isAdmin: true });
  admin = a.agent;

  subscriber = await signUp();
  await subscriber.agent.patch("/api/account/notifications").send({ emailMarketing: true });
  leaver = await signUp();
  await leaver.agent.patch("/api/account/notifications").send({ emailMarketing: true, reminderEnabled: true });
  reminderOnly = await signUp();
  await reminderOnly.agent.patch("/api/account/notifications").send({ reminderEnabled: true });

  const app = await getApp();
  await request(app).post("/api/email/unsubscribe").send({ token: unsubscribeToken(leaver.email), category: "all" });
  await request(app).post("/api/email/unsubscribe").send({ token: unsubscribeToken("stranger@outreach.test"), category: "marketing" });
  await db.insert(emailEvents).values([
    { email: subscriber.email, userId: subscriber.user.id, kind: "sent", category: "marketing", source: "admin", createdAt: ago(2) },
    { email: reminderOnly.email, userId: reminderOnly.user.id, kind: "sent", category: "reminders", source: "reminder-job", createdAt: ago(1) },
    { email: reminderOnly.email, userId: reminderOnly.user.id, kind: "sent", category: "reminders", source: "reminder-job", createdAt: ago(3) },
    { email: "old@outreach.test", kind: "unsubscribe", category: "marketing", source: "link", createdAt: ago(45) },
  ]);
  invalidateFacts();
});

describe("admin email", () => {
  it("is admin-only on every endpoint", async () => {
    const app = await getApp();
    const { agent } = await signUp();
    for (const [method, path] of [
      ["get", "/api/admin/cc/email"],
      ["get", "/api/admin/cc/email/subscribers.csv"],
      ["post", "/api/admin/cc/email/suppress"],
    ] as const) {
      expect((await request(app)[method](path).send({ email: "x@y.co" })).status).toBe(401);
      expect((await agent[method](path).send({ email: "x@y.co" })).status).toBe(403);
    }
  });

  it("reconciles with direct database counts", async () => {
    const res = await admin.get("/api/admin/cc/email?range=30d");
    expect(res.status).toBe(200);
    const d = res.body;
    const { from, to, prevFrom, prevTo } = resolveRange({ range: "30d" });
    const n = async (kind: string, a: Date, b: Date) =>
      Number((await db.select({ n: sql<number>`count(*)` }).from(emailEvents).where(and(eq(emailEvents.kind, kind), gte(emailEvents.createdAt, a), lt(emailEvents.createdAt, b))))[0].n);

    const sends = await n("sent", from, to);
    const unsubs = await n("unsubscribe", from, to);
    expect(card(d.cards, "sends").value).toBe(sends);
    expect(card(d.cards, "unsubscribes").value).toBe(unsubs);
    expect(card(d.cards, "unsubscribes").prev).toBe(await n("unsubscribe", prevFrom, prevTo));
    // Only the member who used an unsubscribe link counts; the outreach stranger has no account.
    const memberLinkUnsubs = Number(
      (await db.select({ n: sql<number>`count(*)` }).from(emailEvents).where(and(eq(emailEvents.kind, "unsubscribe"), isNotNull(emailEvents.userId), inArray(emailEvents.source, ["link", "one-click"]), gte(emailEvents.createdAt, from), lt(emailEvents.createdAt, to))))[0].n,
    );
    expect(memberLinkUnsubs).toBe(1);
    expect(card(d.cards, "unsubRate").value).toBeCloseTo(Math.round((memberLinkUnsubs / sends) * 1000) / 10, 5);
    expect(sends).toBe(3);
    expect(unsubs).toBe(2);

    // Only `subscriber` is opted in to product news and still subscribed.
    expect(card(d.cards, "subscribers").value).toBe(1);
    // reminderOnly is the only one with reminders on (leaver unsubscribed from all).
    expect(card(d.cards, "reminderSubscribers").value).toBe(1);
    expect(d.reachable).toBe(2);

    const byCat = Object.fromEntries(d.unsubscribesByCategory.map((x: { key: string; value: number }) => [x.key, x.value]));
    expect(byCat).toMatchObject({ all: 1, marketing: 1 });
    const bySource = Object.fromEntries(d.unsubscribesBySource.map((x: { key: string; value: number }) => [x.key, x.value]));
    expect(bySource.link).toBe(2);
    const sendCat = Object.fromEntries(d.sendsByCategory.map((x: { key: string; value: number }) => [x.key, x.value]));
    expect(sendCat).toMatchObject({ marketing: 1, reminders: 2 });
    expect(d.series.reduce((s: number, p: { sends: number }) => s + p.sends, 0)).toBe(sends);

    // Recent: account holders by name with an id, strangers masked.
    const mine = d.recent.find((r: { userId: number | null }) => r.userId === leaver.user.id);
    expect(mine.name).toBeTruthy();
    expect(mine.email).toBeNull();
    const stranger = d.recent.find((r: { userId: number | null }) => r.userId === null);
    expect(stranger.email).toBe("s***@outreach.test");
    expect(JSON.stringify(d)).not.toContain("stranger@outreach.test");
  });

  it("exports a mailing list that excludes unsubscribed and suppressed people", async () => {
    const res = await admin.get("/api/admin/cc/email/subscribers.csv");
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toMatch(/text\/csv/);
    const lines = res.text.trim().split(/\r\n/);
    expect(lines[0]).toBe("email,first_name,account_type,city,state,signup_date,unsubscribe_url");
    const body = lines.slice(1).join("\n");
    expect(body).toContain(subscriber.email);
    expect(body).not.toContain(leaver.email);
    expect(body).not.toContain(reminderOnly.email);
    const row = lines.find((l) => l.startsWith(subscriber.email))!;
    const url = row.split(",").at(-1)!;
    const token = decodeURIComponent(new URL(url).searchParams.get("token")!);
    expect(verifyUnsubscribeToken(token)).toBe(subscriber.email);

    // Admin suppresses the subscriber (they replied "stop").
    const sup = await admin.post("/api/admin/cc/email/suppress").send({ email: subscriber.email.toUpperCase() });
    expect(sup.status).toBe(200);
    expect((await storage.getUserById(subscriber.user.id))!.unsubscribedAt).toBeTruthy();
    const after = await admin.get("/api/admin/cc/email/subscribers.csv");
    expect(after.text).not.toContain(subscriber.email);
    const ev = await db.select().from(emailEvents).where(eq(emailEvents.email, subscriber.email));
    expect(ev.some((e) => e.kind === "unsubscribe" && e.source === "admin")).toBe(true);

    expect((await admin.post("/api/admin/cc/email/suppress").send({ email: "not-an-email" })).status).toBe(400);
  });
});

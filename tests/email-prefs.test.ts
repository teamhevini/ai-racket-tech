import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getApp, request, signUp, storage } from "./helpers";
import { setSenderForTests, unsubscribeToken, unsubscribeUrl, verifyUnsubscribeToken, type MailMessage } from "../server/email";
import { runReminderJob } from "../server/reminder-mailer";
import { db } from "../server/db";
import { emailEvents } from "../shared/schema";

const outbox: MailMessage[] = [];
beforeAll(async () => {
  await getApp();
  setSenderForTests(async (m) => {
    outbox.push(m);
  });
});
afterAll(() => setSenderForTests(null));

const eventsFor = (email: string) => db.select().from(emailEvents).where(eq(emailEvents.email, email.toLowerCase()));
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();

describe("unsubscribe tokens", () => {
  it("round-trips and rejects tampering", () => {
    const t = unsubscribeToken("Someone@Gmail.com");
    expect(verifyUnsubscribeToken(t)).toBe("someone@gmail.com");
    const [p, s] = t.split(".");
    expect(verifyUnsubscribeToken(`${Buffer.from("other@gmail.com").toString("base64url")}.${s}`)).toBeNull();
    expect(verifyUnsubscribeToken(`${p}.${s.slice(0, -2)}AA`)).toBeNull();
    expect(verifyUnsubscribeToken("garbage")).toBeNull();
    expect(verifyUnsubscribeToken(undefined)).toBeNull();
    expect(unsubscribeUrl("a@b.co", "marketing")).toMatch(/\/unsubscribe\?token=.+&c=marketing$/);
  });
});

describe("unsubscribe endpoints", () => {
  it("unsubscribes an account holder by category and lets them resubscribe", async () => {
    const app = await getApp();
    const { agent, user, email } = await signUp();
    await agent.patch("/api/account/notifications").send({ reminderEnabled: true, emailMarketing: true });
    const token = unsubscribeToken(email);

    const status = await request(app).get(`/api/email/unsubscribe?token=${encodeURIComponent(token)}`);
    expect(status.status).toBe(200);
    expect(status.body.email).toMatch(/^p\*\*\*@example\.com$/);
    expect(status.body.categories).toEqual({ marketing: true, reminders: true });

    const off = await request(app).post("/api/email/unsubscribe").send({ token, category: "marketing" });
    expect(off.status).toBe(200);
    expect(off.body.categories).toEqual({ marketing: false, reminders: true });
    expect((await storage.getUserById(user.id))!.emailMarketing).toBe(false);

    const all = await request(app).post("/api/email/unsubscribe").send({ token, category: "all", undo: off.body.undo });
    expect(all.body.unsubscribedAll).toBe(true);
    expect((await storage.getUserById(user.id))!.unsubscribedAt).toBeTruthy();

    const back = await request(app).post("/api/email/resubscribe").send({ token, category: "reminders", undo: all.body.undo });
    expect(back.body.unsubscribedAll).toBe(false);
    expect(back.body.categories.reminders).toBe(true);

    const ev = await eventsFor(email);
    expect(ev.filter((e) => e.kind === "unsubscribe").map((e) => e.category).sort()).toEqual(["all", "marketing"]);
    expect(ev.some((e) => e.kind === "resubscribe" && e.category === "reminders")).toBe(true);
    expect(ev.some((e) => e.kind === "subscribe" && e.source === "account")).toBe(true);
  });

  it("works for people without an account", async () => {
    const app = await getApp();
    const email = `outreach-${Date.now()}@clubmail.test`;
    const token = unsubscribeToken(email);
    const res = await request(app).post("/api/email/unsubscribe").send({ token, category: "all" });
    expect(res.status).toBe(200);
    expect(res.body.hasAccount).toBe(false);
    expect(res.body.unsubscribedAll).toBe(true);
    const ev = await eventsFor(email);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ kind: "unsubscribe", category: "all", source: "link", userId: null });
  });

  it("rejects bad tokens", async () => {
    const app = await getApp();
    expect((await request(app).get("/api/email/unsubscribe?token=nope")).status).toBe(400);
    expect((await request(app).post("/api/email/unsubscribe").send({ token: "nope", category: "all" })).status).toBe(400);
    expect((await request(app).post("/api/email/unsubscribe/one-click?token=nope")).status).toBe(400);
    const forged = `${Buffer.from("victim@example.com").toString("base64url")}.${"A".repeat(43)}`;
    expect((await request(app).post("/api/email/unsubscribe").send({ token: forged, category: "all" })).status).toBe(400);
  });

  it("supports RFC 8058 one-click", async () => {
    const app = await getApp();
    const { user, email } = await signUp();
    const res = await request(app)
      .post(`/api/email/unsubscribe/one-click?token=${encodeURIComponent(unsubscribeToken(email))}`)
      .type("form")
      .send("List-Unsubscribe=One-Click");
    expect(res.status).toBe(200);
    expect((await storage.getUserById(user.id))!.unsubscribedAt).toBeTruthy();
    expect((await eventsFor(email)).some((e) => e.source === "one-click" && e.category === "all")).toBe(true);
  });

  it("signup opt-in and the profile reflect product news", async () => {
    const { agent, user } = await signUp();
    expect((await agent.get("/api/account/profile")).body.emailMarketing).toBe(false);
    expect((await storage.getUserById(user.id))!.emailMarketing).toBe(false);
    const app = await getApp();
    const optIn = request.agent(app);
    const email = `optin${Date.now()}@example.com`;
    const res = await optIn
      .post("/api/auth/signup")
      .set("X-Forwarded-For", "10.250.1.1")
      .send({ email, password: "correct-horse", firstName: "Opt", lastName: "In", emailMarketing: true });
    expect(res.status).toBe(201);
    expect((await optIn.get("/api/account/profile")).body.emailMarketing).toBe(true);
    const off = await optIn.patch("/api/account/notifications").send({ emailMarketing: false });
    expect(off.body.emailMarketing).toBe(false);
    expect((await eventsFor(email)).map((e) => `${e.kind}:${e.source}`).sort()).toEqual(["subscribe:signup", "unsubscribe:account"]);
  });
});

describe("reminder job", () => {
  async function dueRacket(agent: Awaited<ReturnType<typeof signUp>>["agent"]) {
    await agent.patch("/api/account/notifications").send({ reminderEnabled: true });
    const r = await agent.post("/api/bag/rackets").send({ nickname: "Main", restringIntervalDays: 14 });
    await agent.post(`/api/bag/rackets/${r.body.id}/jobs`).send({ strungAt: daysAgo(20), mains: "RPM" });
  }

  it("skips unsubscribed people, adds unsubscribe links and logs each send", async () => {
    const a = await signUp();
    const b = await signUp();
    await dueRacket(a.agent);
    await dueRacket(b.agent);
    await storage.updateUser(b.user.id, { unsubscribedAt: new Date() });

    const sent: MailMessage[] = [];
    await runReminderJob({ send: async (m) => void sent.push(m) });
    const mine = sent.filter((m) => m.to === a.email);
    expect(mine).toHaveLength(1);
    expect(sent.some((m) => m.to === b.email)).toBe(false);
    expect(mine[0].text).toContain("/unsubscribe?token=");
    expect(mine[0].headers?.["List-Unsubscribe"]).toMatch(/^<https?:\/\/.+\/api\/email\/unsubscribe\/one-click\?token=.+>$/);
    expect(mine[0].headers?.["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");

    const ev = await eventsFor(a.email);
    expect(ev.filter((e) => e.kind === "sent" && e.category === "reminders")).toHaveLength(1);
    expect((await eventsFor(b.email)).filter((e) => e.kind === "sent")).toHaveLength(0);
  });
});

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getApp, request, signUp, storage } from "./helpers";
import { setSenderForTests, type MailMessage } from "../server/email";
import { hashResetToken } from "../server/routes/password-reset";
import { db } from "../server/db";
import { passwordResets, emailEvents } from "../shared/schema";

const outbox: MailMessage[] = [];
let ip = 0;
const fresh = () => `172.16.${(++ip >> 8) & 255}.${ip & 255}`;

async function forgot(email: string) {
  const app = await getApp();
  return request(app).post("/api/auth/forgot").set("X-Forwarded-For", fresh()).send({ email });
}
const tokenFrom = (m: MailMessage) => decodeURIComponent(/reset-password\?token=([^\s"&<]+)/.exec(m.text)![1]);

beforeAll(async () => {
  await getApp();
  setSenderForTests(async (m) => {
    outbox.push(m);
  });
});
afterAll(() => setSenderForTests(null));

describe("password reset", () => {
  it("emails a single-use link, stores only its hash, and signs the person in", async () => {
    const { user, email } = await signUp();
    const res = await forgot(email);
    expect(res.status).toBe(200);
    const mail = outbox.filter((m) => m.to === email).at(-1)!;
    expect(mail).toBeTruthy();
    const token = tokenFrom(mail);
    // The token never appears in the response.
    expect(JSON.stringify(res.body)).not.toContain(token);
    // Transactional: no list-unsubscribe headers.
    expect(mail.headers?.["List-Unsubscribe"]).toBeUndefined();

    const rows = await db.select().from(passwordResets).where(eq(passwordResets.userId, user.id));
    expect(rows).toHaveLength(1);
    expect(rows[0].tokenHash).toBe(hashResetToken(token));
    expect(rows[0].tokenHash).not.toContain(token);
    expect(rows[0].expiresAt.getTime() - Date.now()).toBeGreaterThan(55 * 60_000);

    const app = await getApp();
    const agent = request.agent(app);
    const reset = await agent.post("/api/auth/reset").set("X-Forwarded-For", fresh()).send({ token, password: "brand-new-pass" });
    expect(reset.status).toBe(200);
    expect(reset.body.email).toBe(email);
    expect(JSON.stringify(reset.body)).not.toMatch(/passwordHash|\$2[aby]\$/);
    expect((await agent.get("/api/auth/me")).body.id).toBe(user.id);

    // New password works, old one doesn't.
    const login = (password: string) => request(app).post("/api/auth/login").set("X-Forwarded-For", fresh()).send({ email, password });
    expect((await login("brand-new-pass")).status).toBe(200);
    expect((await login("correct-horse")).status).toBe(401);

    // Used once: a second use fails.
    const again = await request(app).post("/api/auth/reset").set("X-Forwarded-For", fresh()).send({ token, password: "another-pass-1" });
    expect(again.status).toBe(400);

    const sent = await db.select().from(emailEvents).where(eq(emailEvents.userId, user.id));
    expect(sent.some((e) => e.kind === "sent" && e.category === "transactional")).toBe(true);
  });

  it("keeps the setup someone made before they got back in through a reset link", async () => {
    const { email } = await signUp();
    await forgot(email);
    const token = tokenFrom(outbox.filter((m) => m.to === email).at(-1)!);
    const guest = request.agent(await getApp());
    const run = await guest.post("/api/recommend").set("X-Forwarded-For", fresh()).send({ racketId: null });
    expect(run.status).toBe(201);
    expect((await guest.post("/api/auth/reset").set("X-Forwarded-For", fresh()).send({ token, password: "back-on-court" })).status).toBe(200);
    const history = (await guest.get("/api/account/recommendations")).body;
    expect(history.map((r: { id: number }) => r.id)).toContain(run.body.runId);
  });

  it("lets an account with no password (v1 buyer) set one", async () => {
    const { user, email } = await signUp();
    await storage.updateUser(user.id, { passwordHash: null });
    await forgot(email);
    const token = tokenFrom(outbox.filter((m) => m.to === email).at(-1)!);
    const app = await getApp();
    const res = await request(app).post("/api/auth/reset").set("X-Forwarded-For", fresh()).send({ token, password: "first-password" });
    expect(res.status).toBe(200);
    expect((await storage.getUserById(user.id))!.passwordHash).toBeTruthy();
  });

  it("rejects expired, superseded and garbage tokens", async () => {
    const app = await getApp();
    const { user, email } = await signUp();
    await forgot(email);
    const first = tokenFrom(outbox.filter((m) => m.to === email).at(-1)!);
    await forgot(email);
    const second = tokenFrom(outbox.filter((m) => m.to === email).at(-1)!);
    expect(second).not.toBe(first);

    const reset = (token: string) => request(app).post("/api/auth/reset").set("X-Forwarded-For", fresh()).send({ token, password: "whatever-123" });
    // A newer link replaces the older one.
    expect((await reset(first)).status).toBe(400);
    expect((await reset("not-a-real-token")).status).toBe(400);
    expect((await reset("")).status).toBe(400);

    await db.update(passwordResets).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(passwordResets.userId, user.id));
    expect((await reset(second)).status).toBe(400);
    // Short passwords are refused before the token is spent.
    const short = await request(app).post("/api/auth/reset").set("X-Forwarded-For", fresh()).send({ token: second, password: "short" });
    expect(short.status).toBe(400);
  });

  it("answers identically for unknown emails and sends nothing", async () => {
    const { email } = await signUp();
    const known = await forgot(email);
    const before = outbox.length;
    const unknown = await forgot(`nobody-${Date.now()}@example.com`);
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual(known.body);
    expect(outbox.length).toBe(before);
  });

  it("rate limits requests for the same email", async () => {
    const { email } = await signUp();
    const statuses: number[] = [];
    for (let i = 0; i < 7; i++) statuses.push((await forgot(email)).status);
    expect(statuses.slice(0, 5).every((s) => s === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
  });

  it("doesn't leak the token when email isn't configured", async () => {
    setSenderForTests(null);
    const prev = process.env.RESEND_API_KEY;
    delete process.env.RESEND_API_KEY;
    try {
      const { user, email } = await signUp();
      const res = await forgot(email);
      expect(res.status).toBe(200);
      expect(Object.keys(res.body)).toEqual(["message"]);
      expect((await db.select().from(passwordResets).where(eq(passwordResets.userId, user.id))).length).toBe(1);
    } finally {
      if (prev) process.env.RESEND_API_KEY = prev;
      setSenderForTests(async (m) => {
        outbox.push(m);
      });
    }
  });
});

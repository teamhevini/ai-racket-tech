import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getApp, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { savedRackets, users } from "../shared/schema";
import { invalidateFacts } from "../server/admin/facts";
import { cleanSignupSource, cleanUtm } from "../shared/signup-source";

let ip = 0;
const fromIp = () => `10.77.${(ip >> 8) & 255}.${ip++ & 255}`;

async function signUpWith(body: Record<string, unknown>) {
  const app = await getApp();
  const agent = request.agent(app);
  const email = `src${Date.now()}${ip}@example.com`;
  const res = await agent
    .post("/api/auth/signup")
    .set("X-Forwarded-For", fromIp())
    .send({ email, password: "correct-horse", firstName: "Src", lastName: "Player", ...body });
  return { res, agent, email, user: await storage.getUserByEmail(email) };
}

describe("cleanUtm", () => {
  it("trims, lowercases and caps at 80 characters", () => {
    expect(cleanUtm("  Instagram  ")).toBe("instagram");
    expect(cleanUtm("Spring  Sale")).toBe("spring sale");
    expect(cleanUtm("a".repeat(200))).toHaveLength(80);
    expect(cleanUtm("bf-2026-11-27")).toBe("bf-2026-11-27");
  });
  it("drops empty, non-string, markup and anything that looks personal", () => {
    for (const v of ["", "   ", null, undefined, 42, {}, "<script>", "jane@example.com", "jane%40example.com", "call 555-123-4567", "+1 (555) 123 4567", "5551234567"]) {
      expect(cleanUtm(v), String(v)).toBeNull();
    }
  });
  it("returns null when nothing usable is left", () => {
    expect(cleanSignupSource({ source: "jane@example.com" })).toBeNull();
    expect(cleanSignupSource("google")).toBeNull();
    expect(cleanSignupSource({ source: "Google", medium: "x@y.z", campaign: "Spring" })).toEqual({ source: "google", medium: null, campaign: "spring" });
  });
});

describe("signup source", () => {
  it("stores cleaned first-touch UTMs on the new account and never shows them to the player", async () => {
    const { res, user } = await signUpWith({ signupSource: { source: " Instagram ", medium: "Social", campaign: "Launch-Week" } });
    expect(res.status).toBe(201);
    expect(user).toMatchObject({ signupSource: "instagram", signupMedium: "social", signupCampaign: "launch-week" });
    expect(JSON.stringify(res.body)).not.toMatch(/instagram|signupSource/i);
  });

  it("drops junk or personal values without blocking the signup", async () => {
    const { res, user } = await signUpWith({ signupSource: { source: "jane@example.com", medium: "x".repeat(500), campaign: 7 } });
    expect(res.status).toBe(201);
    expect(user?.signupSource).toBeNull();
    expect(user?.signupMedium).toBe("x".repeat(80));
    expect(user?.signupCampaign).toBeNull();
    const garbage = await signUpWith({ signupSource: "not-an-object" });
    expect(garbage.res.status).toBe(201);
    expect(garbage.user).toMatchObject({ signupSource: null, signupMedium: null, signupCampaign: null });
  });

  it("works from the shop-opening signup (intent stringer) and without any source", async () => {
    const shop = await signUpWith({ intent: "stringer", signupSource: { source: "facebook", campaign: "stringers" } });
    expect(shop.user).toMatchObject({ signupIntent: "stringer", signupSource: "facebook", signupMedium: null, signupCampaign: "stringers" });
    const direct = await signUpWith({});
    expect(direct.user).toMatchObject({ signupSource: null, signupMedium: null, signupCampaign: null });
  });

  it("shows signups and activated by source, a source filter, the CSV column and the detail page", async () => {
    const admin = await signUp();
    await storage.updateUser(admin.user.id, { isAdmin: true });
    const tag = `t${Date.now() % 100000}`;
    const a = await signUpWith({ signupSource: { source: tag, medium: "cpc", campaign: "one" } });
    const b = await signUpWith({ signupSource: { source: tag, medium: "cpc", campaign: "two" } });
    // a is activated: a racket with reminders on, reminders on for the account.
    await db.update(users).set({ reminderEnabled: true }).where(eq(users.id, a.user!.id));
    await db.insert(savedRackets).values({ userId: a.user!.id, nickname: "Main", reminderEnabled: true });
    // b saved a racket but turned reminders off: not activated.
    await db.insert(savedRackets).values({ userId: b.user!.id, nickname: "Spare", reminderEnabled: true });
    invalidateFacts();

    const res = await admin.agent.get("/api/admin/cc/customers?range=all&pageSize=1");
    expect(res.status).toBe(200);
    const row = res.body.bySource.find((x: { source: string }) => x.source === tag);
    expect(row).toMatchObject({ label: tag, total: 2, inRange: 2, activatedTotal: 1, activatedInRange: 1 });
    const direct = res.body.bySource.find((x: { source: string | null }) => x.source === null);
    expect(direct.label).toBe("(direct / unknown)");
    const sum = (k: string) => res.body.bySource.reduce((n: number, x: Record<string, number>) => n + x[k], 0);
    expect(sum("total")).toBe(res.body.totals.all);
    expect(sum("activatedTotal")).toBe(res.body.totals.activated);
    const camp = res.body.byCampaign.filter((x: { source: string }) => x.source === tag);
    expect(camp.map((x: { label: string }) => x.label).sort()).toEqual([`${tag} / cpc / one`, `${tag} / cpc / two`]);

    const filtered = await admin.agent.get(`/api/admin/cc/customers?range=all&source=${tag}&pageSize=50`);
    expect(filtered.body.matched).toBe(2);
    expect(filtered.body.rows.find((r: { id: number }) => r.id === a.user!.id)).toMatchObject({ signupSource: tag, signupMedium: "cpc", signupCampaign: "one", activated: true });
    const none = await admin.agent.get(`/api/admin/cc/customers?range=all&source=none&pageSize=200`);
    expect(none.body.rows.every((r: { signupSource: string | null }) => r.signupSource === null)).toBe(true);

    const csv = await admin.agent.get(`/api/admin/cc/customers.csv?range=all&source=${tag}`);
    expect(csv.status).toBe(200);
    const [head, ...lines] = csv.text.trim().split(/\r\n/);
    expect(head).toContain("signup_source,signup_medium,signup_campaign,activated");
    expect(lines).toHaveLength(2);
    expect(lines.some((l) => l.includes(`${tag},cpc,one,yes`))).toBe(true);

    const detail = await admin.agent.get(`/api/admin/cc/customers/${a.user!.id}`);
    expect(detail.body.profile).toMatchObject({ signupSource: tag, signupCampaign: "one", activated: true });
    expect(detail.body.timeline.find((t: { kind: string }) => t.kind === "signup").detail).toContain(`via ${tag} / cpc / one`);
  });
});

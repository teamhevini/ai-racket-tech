import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { makeBrand, makeShop, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { activityEvents, emailEvents, savedRackets, users } from "../shared/schema";
import { invalidateFacts } from "../server/admin/facts";
import { recordPlanChange } from "../server/plan-events";

describe("numbers check", () => {
  it("every dashboard figure matches an independent SQL count, and sections agree", async () => {
    // A spread of real-looking activity.
    const players = await Promise.all([signUp(), signUp(), signUp({ tier: "pro" })]);
    await db.update(users).set({ homeCity: "Austin", homeState: "TX", homeZip: "78701", locationSource: "entered", emailMarketing: true }).where(eq(users.id, players[0].user.id));
    await db.insert(savedRackets).values({ userId: players[1].user.id, nickname: "Match" });
    const shop = await makeShop({ pro: true });
    await makeBrand({ kind: "string", plan: "insights" });
    await recordPlanChange({ subjectType: "user", subjectId: players[2].user.id, userId: players[2].user.id, fromPlan: "free", toPlan: "pro", interval: "month", source: "admin" });
    await db.insert(activityEvents).values([
      { kind: "stringer_search", city: "Nashville", state: "TN", zip: "37203" },
      { userId: players[0].user.id, kind: "stringer_search", city: "Austin", state: "TX", zip: "78701" },
    ]);
    await db.insert(emailEvents).values([
      { email: players[0].email, userId: players[0].user.id, kind: "sent", category: "reminders", source: "reminder-job" },
      { email: "someone@outreach.example", kind: "unsubscribe", category: "marketing", source: "link" },
    ]);
    // Signup sources, an activated player, and invites (incl. an admin's, which must not count).
    await db.update(users).set({ signupSource: "instagram", signupMedium: "social", signupCampaign: "launch" }).where(eq(users.id, players[0].user.id));
    await db.update(users).set({ signupSource: "google", reminderEnabled: true }).where(eq(users.id, players[1].user.id));
    await players[0].agent.post("/api/stringers/invites").send({ placeId: "reconcile-place-1", name: "Reconcile Racquets", address: "1 Main St, Austin, TX 78701" });
    await players[1].agent.post("/api/stringers/invites").send({ placeId: "reconcile-place-1", name: "Reconcile Racquets", address: "1 Main St, Austin, TX 78701" });
    await players[1].agent.post("/api/stringers/invites").send({ placeId: "reconcile-place-2", name: "Other Strings" });
    const booking = await players[1].agent.post(`/api/shops/${shop.shop.slug}/bookings`).send({ racketLabel: "Blade 98", dropOffAt: new Date().toISOString() });
    expect([200, 201]).toContain(booking.status);

    // Admin activity must not count anywhere.
    const admin = await signUp();
    await storage.updateUser(admin.user.id, { isAdmin: true });
    await db.insert(activityEvents).values({ userId: admin.user.id, kind: "stringer_search", city: "Austin", state: "TX" });
    await db.insert(savedRackets).values({ userId: admin.user.id, nickname: "Admin's racket" });
    await admin.agent.post("/api/stringers/invites").send({ placeId: "reconcile-place-1", name: "Reconcile Racquets" });
    invalidateFacts();

    const res = await admin.agent.get("/api/admin/cc/reconcile");
    expect(res.status).toBe(200);
    const failed = (res.body.checks as Array<{ ok: boolean }>).filter((c) => !c.ok);
    expect(failed, JSON.stringify(failed, null, 1)).toEqual([]);
    expect(res.body.total).toBeGreaterThan(40);
  });

  it("is admin-only", async () => {
    const p = await signUp();
    expect((await p.agent.get("/api/admin/cc/reconcile")).status).toBe(403);
  });
});

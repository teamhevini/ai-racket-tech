import { afterEach, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getApp, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { planEvents, users } from "../shared/schema";
import { setStripeForTests } from "../server/routes/billing";
import { invalidateFacts } from "../server/admin/facts";
import { invalidateStripeRevenue } from "../server/admin/stripe-revenue";

afterEach(() => {
  setStripeForTests(null);
  invalidateStripeRevenue();
});

/** A v1-era paid player: tier and a saved subscription id, nothing in the plan log. */
async function legacy(tier: "pro" | "club", subId: string) {
  const p = await signUp();
  await db.update(users).set({ tier, stripeSubscriptionId: subId }).where(eq(users.id, p.user.id));
  return p;
}

const price = (cents: number) => ({ items: { data: [{ quantity: 1, price: { unit_amount: cents, recurring: { interval: "month", interval_count: 1 } } }] } });

describe("Plans vs Stripe", () => {
  it("previews, then writes only what Stripe really bills, links the live subscription, and leaves access alone", async () => {
    await getApp();
    const admin = await signUp();
    await storage.updateUser(admin.user.id, { isAdmin: true });
    const ended = await legacy("club", "sub_ended");
    const gone = await legacy("club", "sub_gone");
    const live = await legacy("club", "sub_live");
    const updates: Array<{ id: string; metadata: Record<string, string> }> = [];
    const start = Math.floor(Date.now() / 1000) - 200 * 86400;
    setStripeForTests({
      subscriptions: {
        retrieve: async (id: string) => {
          if (id === "sub_ended") return { id, status: "canceled", metadata: {}, ...price(199) };
          if (id === "sub_live") return { id, status: "active", metadata: {}, start_date: start, ...price(199) };
          throw Object.assign(new Error("No such subscription: sub_gone"), { code: "resource_missing" });
        },
        update: async (id: string, body: { metadata: Record<string, string> }) => {
          updates.push({ id, metadata: body.metadata });
          return {};
        },
        list: async () => ({ data: [] }),
      },
    } as any);

    // Signed-out and non-admin callers get nothing.
    const app = await getApp();
    expect((await request(app).get("/api/admin/cc/stripe-sync")).status).toBe(401);
    expect((await ended.agent.post("/api/admin/cc/stripe-sync")).status).toBe(403);

    // Before: the dashboard assumes list price for all three.
    invalidateFacts();
    const before = (await admin.agent.get("/api/admin/cc/revenue?range=30d")).body;
    expect(before.mrr.now).toBeGreaterThanOrEqual(3 * 1299);

    const preview = (await admin.agent.get("/api/admin/cc/stripe-sync")).body;
    const row = (id: number) => preview.rows.find((r: { userId: number }) => r.userId === id);
    expect(row(ended.user.id)).toMatchObject({ status: "not-billing", stripeStatus: "canceled", action: "record-not-billing", stripeMrrCents: 0 });
    expect(row(gone.user.id)).toMatchObject({ status: "not-billing", stripeStatus: "not found" });
    expect(row(live.user.id)).toMatchObject({ status: "billing", stripeMrrCents: 199, action: "record-billing", linkMetadata: true });
    expect(JSON.stringify(preview)).not.toMatch(/sub_/);
    // Preview writes nothing.
    expect(await db.select().from(planEvents).where(eq(planEvents.subjectId, live.user.id))).toHaveLength(0);
    expect(updates).toHaveLength(0);

    const applied = await admin.agent.post("/api/admin/cc/stripe-sync");
    expect(applied.status).toBe(200);
    const [liveEvent] = await db.select().from(planEvents).where(and(eq(planEvents.subjectType, "user"), eq(planEvents.subjectId, live.user.id)));
    expect(liveEvent).toMatchObject({ toPlan: "club", mrrCents: 199, source: "stripe" });
    expect(liveEvent.createdAt.getTime()).toBe(start * 1000);
    expect(updates).toEqual([{ id: "sub_live", metadata: { userId: String(live.user.id) } }]);

    // Nobody lost access.
    for (const p of [ended, gone, live]) expect((await storage.getUserById(p.user.id))?.tier).toBe("club");

    // After: revenue is what Stripe bills from these three.
    invalidateFacts();
    const after = (await admin.agent.get("/api/admin/cc/revenue?range=30d")).body;
    expect(after.mrr.now).toBe(before.mrr.now - 3 * 1299 + 199);

    // Writing down "Stripe bills nothing" isn't an upgrade.
    expect(after.upgrades.filter((c: { mrrDeltaCents: number; fromPlan: string; toPlan: string }) => c.fromPlan === c.toPlan && c.mrrDeltaCents === 0)).toEqual([]);

    // Running it again changes nothing.
    const again = (await admin.agent.get("/api/admin/cc/stripe-sync")).body;
    expect(again.rows.filter((r: { userId: number }) => [ended.user.id, gone.user.id].includes(r.userId)).every((r: { action: string }) => r.action === "none")).toBe(true);
    expect(again.rows.find((r: { userId: number }) => r.userId === live.user.id).action).toBe("none");
  });

  it("stops without changing anything when Stripe doesn't answer", async () => {
    await getApp();
    const admin = await signUp();
    await storage.updateUser(admin.user.id, { isAdmin: true });
    const p = await legacy("club", "sub_timeout");
    setStripeForTests({ subscriptions: { retrieve: async () => { throw Object.assign(new Error("timeout"), { type: "StripeConnectionError" }); }, list: async () => ({ data: [] }) } } as any);
    expect((await admin.agent.get("/api/admin/cc/stripe-sync")).status).toBe(502);
    expect((await admin.agent.post("/api/admin/cc/stripe-sync")).status).toBe(502);
    expect(await db.select().from(planEvents).where(eq(planEvents.subjectId, p.user.id))).toHaveLength(0);
  });
});

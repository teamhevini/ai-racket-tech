import { beforeAll, describe, expect, it } from "vitest";
import request from "supertest";
import type { Express } from "express";
import { eq } from "drizzle-orm";
import { getApp, makeBrand, makeShop, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { users } from "../shared/schema";
import { adminCcRouter } from "../server/routes/admin-cc";
import { adminRouter } from "../server/routes/admin";
import { invalidateFacts } from "../server/admin/facts";

/**
 * The command centre is admin-only, enforced on the server. This test discovers
 * every route on the admin routers itself, so a section added later is covered
 * automatically: signed-out callers get 401, every kind of non-admin gets 403,
 * and none of those responses carries any data.
 */

interface RouteDef {
  method: "get" | "post" | "patch" | "put" | "delete";
  path: string;
}

function routesOf(router: { stack: any[] }): RouteDef[] {
  const out: RouteDef[] = [];
  for (const layer of router.stack) {
    if (!layer.route) continue;
    const path: string = layer.route.path;
    for (const m of Object.keys(layer.route.methods)) out.push({ method: m as RouteDef["method"], path });
  }
  return out;
}

const SECRET_PATTERNS: RegExp[] = [
  /passwordHash/i,
  /password_hash/i,
  /\$2[aby]\$\d{2}\$/, // bcrypt hash
  /\bcus_[A-Za-z0-9]{4,}/, // Stripe customer
  /\bsub_[A-Za-z0-9]{4,}/, // Stripe subscription
  /\bpm_[A-Za-z0-9]{4,}/, // payment method
  /\b(pi|ch|in|src|card)_[A-Za-z0-9]{8,}/, // payment intents, charges, invoices, cards
  /last4/i,
  /exp_month|exp_year/i,
  /tokenHash|token_hash/i,
];

let app: Express;
let userId = 0;
let ccRoutes: RouteDef[];
let allAdminRoutes: RouteDef[];
const fill = (p: string) => p.replace(/:id\b/g, String(userId)).replace(/:[A-Za-z]+/g, "1");

beforeAll(async () => {
  app = await getApp();
  ccRoutes = routesOf(adminCcRouter);
  allAdminRoutes = [...ccRoutes, ...routesOf(adminRouter)];
  // A paying player with a password and Stripe ids in the database, so a leak would show.
  const p = await signUp();
  userId = p.user.id;
  await db.update(users).set({ tier: "pro", stripeCustomerId: "cus_LEAKCHECK1234", stripeSubscriptionId: "sub_LEAKCHECK1234" }).where(eq(users.id, userId));
  invalidateFacts();
});

describe("command centre access", () => {
  it("covers every section's endpoints", () => {
    const paths = ccRoutes.map((r) => r.path);
    for (const s of ["overview", "visitors", "customers", "markets", "invited-stringers", "revenue", "engagement", "email", "investors", "meta"]) {
      expect(paths.some((p) => p.startsWith(`/api/admin/cc/${s}`)), `missing /api/admin/cc/${s}`).toBe(true);
    }
    // Every command centre route lives under the guarded prefix.
    for (const r of ccRoutes) expect(r.path.startsWith("/api/admin/cc")).toBe(true);
  });

  it("gives signed-out callers a 401 and nothing else", async () => {
    for (const r of allAdminRoutes) {
      const res = await request(app)[r.method](fill(r.path)).send({});
      expect(res.status, `${r.method.toUpperCase()} ${r.path}`).toBe(401);
      expect(Object.keys(res.body)).toEqual(["message"]);
    }
  });

  it("gives players, stringers, brands and retailers a 403 and nothing else", async () => {
    const callers = [
      (await signUp()).agent,
      (await signUp({ tier: "club" })).agent, // paying players are still not admins
      (await makeShop({ pro: true })).agent,
      (await makeBrand({ kind: "string", plan: "partner", verified: true })).agent,
      (await makeBrand({ kind: "racket" })).agent,
      (await makeBrand({ kind: "retailer" })).agent,
    ];
    for (const agent of callers) {
      for (const r of allAdminRoutes) {
        const res = await agent[r.method](fill(r.path)).send({});
        expect(res.status, `${r.method.toUpperCase()} ${r.path}`).toBe(403);
        expect(Object.keys(res.body)).toEqual(["message"]);
        expect(res.headers["content-type"] ?? "").not.toMatch(/csv/);
      }
    }
  });

  it("rejects a forged admin flag in the body or a query string", async () => {
    const { agent } = await signUp();
    const res = await agent.get("/api/admin/cc/overview?isAdmin=true&admin=1").set("X-Admin", "1");
    expect(res.status).toBe(403);
    const patch = await agent.patch("/api/account/profile").send({ isAdmin: true });
    expect(patch.status).toBe(200);
    expect((await agent.get("/api/admin/cc/overview")).status).toBe(403);
  });

  it("stops working the moment admin is revoked", async () => {
    const a = await signUp();
    await storage.updateUser(a.user.id, { isAdmin: true });
    expect((await a.agent.get("/api/admin/cc/overview")).status).toBe(200);
    await storage.updateUser(a.user.id, { isAdmin: false });
    expect((await a.agent.get("/api/admin/cc/overview")).status).toBe(403);
  });
});

describe("what admins see", () => {
  it("serves every GET endpoint, uncached, without a password hash or payment detail", async () => {
    const a = await signUp();
    await storage.updateUser(a.user.id, { isAdmin: true });
    invalidateFacts();
    for (const r of ccRoutes.filter((x) => x.method === "get")) {
      for (const qs of ["", "?range=all", "?range=today", "?from=2026-01-01&to=2026-12-31"]) {
        const res = await a.agent.get(fill(r.path) + qs);
        expect(res.status, `GET ${r.path}${qs}`).toBe(200);
        expect(res.headers["cache-control"]).toMatch(/no-store/);
        const text = res.text;
        for (const pat of SECRET_PATTERNS) expect(text, `GET ${r.path}${qs} matched ${pat}`).not.toMatch(pat);
      }
    }
  });
});

import { shopifyConfigured } from "../email/discount";
import { syncPerkSoon } from "../perk";
import { Router } from "express";
import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { brands, shops, users } from "@shared/schema";
import { recordActivity } from "../activity";
import { clearCityCache } from "../seo/cities";
import { invalidateCatalog } from "../b2b";
import { asyncHandler, currentUser, requireAdmin } from "../auth";
import { storage } from "../storage";
import { parseBody, parseId } from "./util";
import { listMrrCents, recordPlanChange } from "../plan-events";

export const adminRouter = Router();
adminRouter.use("/api/admin", requireAdmin);

adminRouter.get(
  "/api/admin/users",
  asyncHandler(async (_req, res) => {
    const users = await storage.getAllUsers();
    res.json(
      users.map((u) => ({
        id: u.id,
        email: u.email,
        firstName: u.firstName,
        lastName: u.lastName,
        tier: u.tier,
        isAdmin: u.isAdmin,
        hasPassword: !!u.passwordHash,
        createdAt: u.createdAt,
        updatedAt: u.updatedAt,
      })),
    );
  }),
);

adminRouter.patch(
  "/api/admin/users/:id/tier",
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const data = parseBody(z.object({ tier: z.enum(["free", "pro", "club"]) }), req.body, res);
    if (!data) return;
    const before = id ? await storage.getUserById(id) : undefined;
    if (!id || !before) return res.status(404).json({ message: "User not found" });
    await storage.setUserTier(id, data.tier);
    // A manual grant only counts as recurring revenue when a subscription backs it; otherwise it's a comp.
    await recordPlanChange({
      subjectType: "user",
      subjectId: id,
      userId: id,
      fromPlan: before.tier,
      toPlan: data.tier,
      interval: before.stripeSubscriptionId ? "month" : null,
      mrrCents: before.stripeSubscriptionId ? listMrrCents("user", data.tier, "month") : 0,
      source: "admin",
    });
    // A comped plan gets (or loses) the Hevini member code straight away.
    syncPerkSoon(id);
    res.json({ success: true });
  }),
);

adminRouter.patch(
  "/api/admin/users/:id/admin",
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const data = parseBody(z.object({ isAdmin: z.boolean() }), req.body, res);
    if (!data) return;
    if (id === currentUser(req).id && !data.isAdmin) {
      return res.status(400).json({ message: "You can't remove your own admin access." });
    }
    if (!id || !(await storage.getUserById(id))) return res.status(404).json({ message: "User not found" });
    await storage.updateUser(id, { isAdmin: data.isAdmin });
    res.json({ success: true });
  }),
);

// ─── Launch helpers ─────────────────────────────────────────────────────────

/** Which integrations are configured. Booleans only: key values never leave the server. */
adminRouter.get(
  "/api/admin/integrations",
  asyncHandler(async (_req, res) => {
    const set = (k: string) => !!process.env[k]?.trim();
    const stripeKey = process.env.STRIPE_SECRET_KEY ?? "";
    const appUrl = process.env.APP_URL ?? "";
    res.json([
      { key: "SESSION_SECRET", label: "Login security", ok: set("SESSION_SECRET"), required: true },
      { key: "APP_URL", label: "Site address", ok: /^https:\/\//.test(appUrl), required: true, note: appUrl || undefined },
      {
        key: "STRIPE_SECRET_KEY",
        label: "Stripe payments",
        ok: set("STRIPE_SECRET_KEY"),
        required: true,
        note: stripeKey.startsWith("sk_live_") || stripeKey.startsWith("rk_live_") ? "live mode" : stripeKey ? "test mode" : undefined,
      },
      { key: "STRIPE_WEBHOOK_SECRET", label: "Stripe webhook (upgrades after payment)", ok: set("STRIPE_WEBHOOK_SECRET"), required: true },
      { key: "OPENAI_API_KEY", label: "AI recommendations and chat", ok: set("OPENAI_API_KEY") || set("AI_INTEGRATIONS_OPENAI_API_KEY"), required: true },
      { key: "GOOGLE_MAPS_API_KEY", label: "Stringer search (Google Maps)", ok: set("GOOGLE_MAPS_API_KEY"), required: true },
      { key: "RESEND_API_KEY", label: "Emails from contact@hevini.com (reminders, bookings, welcome, weekly)", ok: set("RESEND_API_KEY"), required: false },
      {
        key: "COMPANY_POSTAL_ADDRESS",
        label: "Postal address in email footers (US law for marketing email)",
        ok: set("COMPANY_POSTAL_ADDRESS"),
        required: false,
      },
      {
        key: "SHOPIFY_MEMBER_DISCOUNT_ID",
        label: "hevini.com member codes for Pro and Club (Shopify)",
        ok: shopifyConfigured("member"),
        required: false,
        note: shopifyConfigured("member") ? undefined : "members see “starts when hevini.com opens” until this is set",
      },
      {
        key: "SHOPIFY_WELCOME_DISCOUNT_ID",
        label: "hevini.com welcome codes for new sign-ups (Shopify)",
        ok: shopifyConfigured("welcome"),
        required: false,
        note: shopifyConfigured("welcome") ? undefined : "welcome emails go out without a code until this is set",
      },
      { key: "CRON_SECRET", label: "External reminder trigger", ok: set("CRON_SECRET"), required: false },
      { key: "AFFILIATE_POSTBACK_SECRET", label: "Retailer sale reports", ok: set("AFFILIATE_POSTBACK_SECRET"), required: false },
    ]);
  }),
);

/** Brands and retailers, newest first, so the team can verify real companies. */
adminRouter.get(
  "/api/admin/brands",
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({
        id: brands.id,
        name: brands.name,
        kind: brands.kind,
        website: brands.website,
        plan: brands.plan,
        claimed: brands.claimed,
        createdAt: brands.createdAt,
        ownerEmail: users.email,
      })
      .from(brands)
      .leftJoin(users, eq(users.id, brands.ownerUserId))
      .where(eq(brands.isDemo, false))
      .orderBy(desc(brands.createdAt));
    res.json(rows);
  }),
);

adminRouter.patch(
  "/api/admin/brands/:id",
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const data = parseBody(z.object({ claimed: z.boolean().optional(), ownerEmail: z.string().email().optional() }), req.body, res);
    if (!data) return;
    const [brand] = id ? await db.select().from(brands).where(eq(brands.id, id)) : [];
    if (!brand) return res.status(404).json({ message: "Brand not found" });
    const patch: Partial<typeof brands.$inferInsert> = {};
    if (data.claimed !== undefined) patch.claimed = data.claimed;
    if (data.ownerEmail) {
      // Hand a listed brand (e.g. Luxilon) to the person who proved they work there.
      const owner = await storage.getUserByEmail(data.ownerEmail.toLowerCase());
      if (!owner) return res.status(400).json({ message: "No 10IS account uses that email. Ask them to sign up first.", field: "ownerEmail" });
      const [other] = await db.select({ id: brands.id }).from(brands).where(and(eq(brands.ownerUserId, owner.id)));
      if (other && other.id !== brand.id) return res.status(409).json({ message: "That account already manages another brand." });
      patch.ownerUserId = owner.id;
    }
    if (!Object.keys(patch).length) return res.json(brand);
    const [updated] = await db.update(brands).set(patch).where(eq(brands.id, brand.id)).returning();
    invalidateCatalog();
    res.json(updated);
  }),
);

// ─── Shops: listing switches ────────────────────────────────────────────────

/** Every real shop, A to Z, with its two listing switches. */
adminRouter.get(
  "/api/admin/shops",
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({
        id: shops.id,
        slug: shops.slug,
        name: shops.name,
        city: shops.city,
        state: shops.state,
        zip: shops.zip,
        email: shops.email,
        plan: shops.plan,
        listed: shops.listed,
        affiliatedWith10is: shops.affiliatedWith10is,
        createdAt: shops.createdAt,
        ownerEmail: users.email,
      })
      .from(shops)
      .leftJoin(users, eq(users.id, shops.ownerUserId))
      .where(eq(shops.isDemo, false))
      .orderBy(shops.name);
    res.json(rows);
  }),
);

/**
 * Flip a shop's switches.
 * - listed: false hides it from every public list and page; the owner's dashboard, bookings and history stay.
 * - affiliatedWith10is: true labels it "Run by the team behind 10IS" wherever players see it.
 *   A label only: it never changes order (distance), plan limits or what free players see.
 */
adminRouter.patch(
  "/api/admin/shops/:id",
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const data = parseBody(z.object({ listed: z.boolean().optional(), affiliatedWith10is: z.boolean().optional() }).strict(), req.body, res);
    if (!data) return;
    const [shop] = id ? await db.select().from(shops).where(eq(shops.id, id)) : [];
    if (!shop) return res.status(404).json({ message: "Shop not found" });
    const patch: Partial<typeof shops.$inferInsert> = {};
    if (data.listed !== undefined && data.listed !== shop.listed) patch.listed = data.listed;
    if (data.affiliatedWith10is !== undefined && data.affiliatedWith10is !== shop.affiliatedWith10is) patch.affiliatedWith10is = data.affiliatedWith10is;
    if (!Object.keys(patch).length) return res.json({ id: shop.id, listed: shop.listed, affiliatedWith10is: shop.affiliatedWith10is });
    const [updated] = await db.update(shops).set(patch).where(eq(shops.id, shop.id)).returning();
    clearCityCache();
    await recordActivity(currentUser(req).id, "admin_shop_update", {
      meta: {
        shopId: shop.id,
        shopName: shop.name,
        ...(patch.listed !== undefined ? { listed: patch.listed } : {}),
        ...(patch.affiliatedWith10is !== undefined ? { affiliatedWith10is: patch.affiliatedWith10is } : {}),
      },
    });
    res.json({ id: updated.id, listed: updated.listed, affiliatedWith10is: updated.affiliatedWith10is });
  }),
);

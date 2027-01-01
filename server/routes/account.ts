import { countryOf, isCountry } from "@shared/countries";
import { LOCALES } from "@shared/locales";
import { Router, type Request } from "express";
import { cleanSignupSource } from "@shared/signup-source";
import bcrypt from "bcryptjs";
import { z } from "zod";
import type { User } from "@shared/schema";
import {
  ADMIN_EMAIL,
  asyncHandler,
  currentUser,
  loadUser,
  publicUser,
  rateLimit,
  requireAuth,
  signIn,
} from "../auth";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "../db";
import { bookings, contactRequests, courtWaitlist } from "@shared/schema";
import { storage } from "../storage";
import { brandForOwner, shopForOwner } from "../b2b";
import { parseBody, parseId } from "./util";
import { recordActivity } from "../activity";
import { recordEmailEvent } from "../email";
import { getStripe } from "./billing";
import { kickEmailProgram } from "../email/program";
import { noteSignup, whoOf } from "../visits/record";
import { perkView } from "../perk";

export const accountRouter = Router();

const emailSchema = z.string().trim().toLowerCase().email("Enter a valid email address").max(160);
const passwordSchema = z.string().min(8, "Use at least 8 characters").max(200);

/** Signs in and moves the setups this browser made as a guest into the account. Signing in starts a new session, so they are carried over. */
export async function signInKeepingRuns(req: Request, user: User) {
  const ids = req.session.anonRuns ?? [];
  await signIn(req, user);
  for (const id of ids) await storage.claimRecommendationRun(id, user.id);
}

const authLimit = rateLimit({ windowMs: 15 * 60_000, max: 20 });

// ─── Auth ───────────────────────────────────────────────────────────────────

accountRouter.post(
  "/api/auth/signup",
  authLimit,
  asyncHandler(async (req, res) => {
    const data = parseBody(
      z.object({
        email: emailSchema,
        password: passwordSchema,
        firstName: z.string().trim().min(1, "First name is required").max(60),
        // Players are only asked for a first name; shops give both.
        lastName: z.string().trim().max(60).optional().transform((v) => v || undefined),
        // Welcome series + weekly string check opt-in from the signup form. Off unless ticked.
        emailMarketing: z.boolean().optional().default(false),
        // Where they came from (e.g. "list your shop"), so they get the right welcome emails.
        intent: z.enum(["player", "stringer", "brand"]).optional(),
        // First-touch utm_* labels the browser remembered. Cleaned below; junk is dropped,
        // never a reason to refuse a signup.
        signupSource: z.unknown().optional(),
        // Where they are and which language they use. Left out = the US and English, as before.
        country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).refine(isCountry, "Pick a country").optional(),
        locale: z.enum(LOCALES).optional(),
      }),
      req.body,
      res,
    );
    if (!data) return;
    const { emailMarketing, intent, signupSource, country, locale, ...signupData } = data;
    const place = { ...(country ? { country } : {}), ...(locale ? { locale } : {}) };
    const src = cleanSignupSource(signupSource);
    const source = src ? { signupSource: src.source, signupMedium: src.medium, signupCampaign: src.campaign } : {};
    const existing = await storage.getUserByEmail(data.email);
    const passwordHash = await bcrypt.hash(data.password, 12);
    let user: User;
    if (existing?.passwordHash) {
      return res.status(409).json({ message: "An account with this email already exists. Try logging in." });
    } else if (existing) {
      // v1 created password-less accounts for people who paid before signing up.
      // Only the browser that made that purchase (it still carries the v1 session)
      // may claim it — otherwise anyone could take over a paid account by email.
      if (req.session.email?.toLowerCase() !== existing.email) {
        return res.status(409).json({
          message:
            "This email already has a 10IS plan. Open 10IS on the device you paid on, or email hello@10is.app and we'll link it for you.",
        });
      }
      user = await storage.updateUser(existing.id, {
        passwordHash,
        firstName: existing.firstName ?? data.firstName,
        lastName: existing.lastName ?? data.lastName,
        signupIntent: existing.signupIntent ?? intent ?? null,
        ...(existing.country ? {} : place),
        // Keep whatever source the v1 account already had (first touch wins).
        ...(existing.signupSource || existing.signupMedium || existing.signupCampaign ? {} : source),
      });
    } else {
      user = await storage.createUser({ ...signupData, signupIntent: intent ?? null, ...source, ...place, passwordHash });
    }
    if (emailMarketing) {
      user = await storage.updateUser(user.id, { emailMarketing: true });
      await recordEmailEvent({ email: user.email, userId: user.id, kind: "subscribe", category: "marketing", source: "signup" });
      // Send the welcome email within a minute rather than at the next five-minute run.
      kickEmailProgram();
    }
    await signInKeepingRuns(req, user);
    await recordActivity(user.id, "signup");
    await noteSignup(whoOf(req), user.id);
    res.status(201).json(publicUser(user));
  }),
);

accountRouter.post(
  "/api/auth/login",
  authLimit,
  asyncHandler(async (req, res) => {
    const data = parseBody(z.object({ email: emailSchema, password: z.string().min(1, "Enter your password") }), req.body, res);
    if (!data) return;
    const user = await storage.getUserByEmail(data.email);
    let valid = false;
    if (user?.passwordHash) {
      valid = await bcrypt.compare(data.password, user.passwordHash);
    } else if (user && user.email === ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
      valid = data.password === process.env.ADMIN_PASSWORD;
    } else {
      await bcrypt.hash(data.password, 4); // keep timing similar for unknown emails
    }
    if (!user || !valid) {
      const needsPassword = !!user && !user.passwordHash;
      return res.status(401).json({
        message: needsPassword
          ? "This account doesn't have a password yet. On the device you used to pay, sign up with this email to set one — your plan and history carry over."
          : "That email and password don't match.",
        needsPassword,
      });
    }
    await signInKeepingRuns(req, user);
    await recordActivity(user.id, "login");
    res.json(publicUser(user));
  }),
);

accountRouter.post("/api/auth/logout", (req, res) => {
  req.session.destroy(() => {
    res.clearCookie("connect.sid");
    res.clearCookie("user_email"); // v1 leftover
    res.json({ success: true });
  });
});

accountRouter.get(
  "/api/auth/me",
  asyncHandler(async (req, res) => {
    const user = await loadUser(req);
    const base = publicUser(user);
    if (!user) return res.json({ ...base, shop: null, brand: null });
    const [shop, brand] = await Promise.all([shopForOwner(user.id), brandForOwner(user.id)]);
    res.json({
      ...base,
      shop: shop ? { id: shop.id, slug: shop.slug, name: shop.name, plan: shop.plan } : null,
      brand: brand ? { id: brand.id, slug: brand.slug, name: brand.name, kind: brand.kind, plan: brand.plan } : null,
    });
  }),
);

// ─── Profile ────────────────────────────────────────────────────────────────

accountRouter.use("/api/account", requireAuth);

accountRouter.get(
  "/api/account/profile",
  asyncHandler(async (req, res) => {
    const u = currentUser(req);
    res.json({
      ...publicUser(u),
      createdAt: u.createdAt,
      reminderEnabled: u.reminderEnabled,
      emailMarketing: u.emailMarketing && !u.unsubscribedAt,
      hasSubscription: !!u.stripeSubscriptionId,
      hasPassword: !!u.passwordHash,
      perk: await perkView(u),
    });
  }),
);

accountRouter.patch(
  "/api/account/profile",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(
      z.object({
        firstName: z.string().trim().min(1).max(60).optional(),
        lastName: z.string().trim().min(1).max(60).optional(),
        email: emailSchema.optional(),
      }),
      req.body,
      res,
    );
    if (!data) return;
    if (data.email && data.email !== user.email && (await storage.getUserByEmail(data.email))) {
      return res.status(409).json({ message: "That email is already in use." });
    }
    const updated = await storage.updateUser(user.id, data);
    res.json(publicUser(updated));
  }),
);

accountRouter.post(
  "/api/account/change-password",
  authLimit,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(
      z.object({ currentPassword: z.string().optional().default(""), newPassword: passwordSchema }),
      req.body,
      res,
    );
    if (!data) return;
    if (user.passwordHash && !(await bcrypt.compare(data.currentPassword, user.passwordHash))) {
      return res.status(401).json({ message: "Your current password is incorrect." });
    }
    await storage.updateUser(user.id, { passwordHash: await bcrypt.hash(data.newPassword, 12) });
    res.json({ success: true });
  }),
);

/** Country and language. The country also decides currency, distances and consent rules. */
accountRouter.patch(
  "/api/account/preferences",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(
      z
        .object({
          country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).refine(isCountry, "Pick a country").optional(),
          locale: z.enum(LOCALES).optional(),
        })
        .refine((d) => d.country !== undefined || d.locale !== undefined, "Nothing to change"),
      req.body,
      res,
    );
    if (!data) return;
    const patch: Partial<User> = {};
    if (data.locale) patch.locale = data.locale;
    if (data.country && data.country !== countryOf(user.country)) {
      patch.country = data.country;
      // A home area belongs to one country; a new country means picking a new one.
      patch.homeCity = null;
      patch.homeState = null;
      patch.homeZip = null;
      patch.locationSource = null;
    }
    const updated = Object.keys(patch).length ? await storage.updateUser(user.id, patch) : user;
    res.json(publicUser(updated));
  }),
);

accountRouter.patch(
  "/api/account/notifications",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(
      z
        .object({ reminderEnabled: z.boolean().optional(), emailMarketing: z.boolean().optional() })
        .refine((d) => d.reminderEnabled !== undefined || d.emailMarketing !== undefined, "Nothing to change"),
      req.body,
      res,
    );
    if (!data) return;
    const patch: Partial<User> = {};
    if (data.reminderEnabled !== undefined) patch.reminderEnabled = data.reminderEnabled;
    if (data.emailMarketing !== undefined) patch.emailMarketing = data.emailMarketing;
    // Switching anything on here is an explicit opt-in, which lifts an earlier "unsubscribe from all".
    if (data.reminderEnabled || data.emailMarketing) patch.unsubscribedAt = null;
    const updated = await storage.updateUser(user.id, patch);
    if (data.emailMarketing !== undefined && data.emailMarketing !== (user.emailMarketing && !user.unsubscribedAt)) {
      await recordEmailEvent({ email: user.email, userId: user.id, kind: data.emailMarketing ? "subscribe" : "unsubscribe", category: "marketing", source: "account" });
    }
    if (data.reminderEnabled !== undefined && data.reminderEnabled !== (user.reminderEnabled && !user.unsubscribedAt)) {
      await recordEmailEvent({ email: user.email, userId: user.id, kind: data.reminderEnabled ? "subscribe" : "unsubscribe", category: "reminders", source: "account" });
    }
    res.json({ success: true, reminderEnabled: updated.reminderEnabled, emailMarketing: updated.emailMarketing && !updated.unsubscribedAt });
  }),
);

// ─── Recommendation history ─────────────────────────────────────────────────

accountRouter.get(
  "/api/account/recommendations",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const runs = await storage.getRecommendationsByUserId(user.id);
    const ids = Array.from(new Set(runs.map((r) => r.racketId).filter((id): id is number => !!id)));
    const rackets = new Map((await Promise.all(ids.map((id) => storage.getRacket(id)))).filter(Boolean).map((r) => [r!.id, r!]));
    res.json(
      runs.map((run) => {
        const racket = run.racketId ? rackets.get(run.racketId) : undefined;
        return {
          id: run.id,
          createdAt: run.createdAt,
          confidence: run.confidence,
          output: run.outputJson,
          savedRacketId: run.savedRacketId,
          racketLabel: run.racketLabel ?? (racket ? `${racket.brand} ${racket.model}` : null),
        };
      }),
    );
  }),
);

accountRouter.delete(
  "/api/account/recommendations/:id",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const id = parseId(req.params.id);
    if (id) await storage.deleteRecommendationRun(id, user.id);
    res.json({ success: true });
  }),
);

// ─── Export & delete ────────────────────────────────────────────────────────

async function exportFor(user: User) {
  const [recommendations, savedRackets, savedStringers, stringJobs, myBookings, courts, requests] = await Promise.all([
    storage.getRecommendationsByUserId(user.id, 10_000),
    storage.getSavedRackets(user.id),
    storage.getSavedStringers(user.id),
    storage.getStringJobsForUser(user.id),
    db.select().from(bookings).where(eq(bookings.playerUserId, user.id)).orderBy(desc(bookings.createdAt)),
    db.select().from(courtWaitlist).where(eq(courtWaitlist.userId, user.id)),
    db.select().from(contactRequests).where(eq(contactRequests.userId, user.id)),
  ]);
  return {
    exportedAt: new Date().toISOString(),
    profile: { email: user.email, firstName: user.firstName, lastName: user.lastName, tier: user.tier, createdAt: user.createdAt },
    homeLocation: { homeCity: user.homeCity, homeState: user.homeState, homeZip: user.homeZip, locationSource: user.locationSource },
    savedRackets,
    stringJobs,
    savedStringers,
    bookings: myBookings,
    recommendations,
    courtBookingSignup: courts[0]?.createdAt ?? null,
    contactRequests: requests.map(({ businessType, need, size, email, note, createdAt }) => ({ businessType, need, size, email, note, createdAt })),
  };
}

accountRouter.get(
  "/api/account/export",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    res.setHeader("Content-Disposition", 'attachment; filename="10is-export.json"');
    res.json(await exportFor(user));
  }),
);

accountRouter.delete(
  "/api/account/delete",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(z.object({ confirm: z.literal("DELETE", { errorMap: () => ({ message: 'Type "DELETE" to confirm' }) }) }), req.body, res);
    if (!data) return;
    const shop = await shopForOwner(user.id);
    const brand = await brandForOwner(user.id);
    // Deleting a stringer deletes their shop and, with it, every player's booking there.
    if (shop) {
      const open = await db
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(eq(bookings.shopId, shop.id), inArray(bookings.status, ["requested", "accepted", "in_progress", "ready"])));
      if (open.length) {
        return res.status(409).json({
          message: `${shop.name} still has ${open.length} open booking${open.length > 1 ? "s" : ""}. Mark ${open.length > 1 ? "them" : "it"} collected or canceled before deleting your account.`,
        });
      }
    }
    // Stop every subscription this account pays for before the account disappears.
    await cancelSubscriptionsNow([user.stripeSubscriptionId, shop?.stripeSubscriptionId, brand?.stripeSubscriptionId]);
    const exportData = await exportFor(user);
    await storage.deleteUser(user.id);
    req.session.destroy(() => {
      res.clearCookie("connect.sid");
      res.json({ success: true, exportData });
    });
  }),
);

/** Cancels subscriptions immediately. One Stripe no longer knows about is already gone. */
async function cancelSubscriptionsNow(ids: Array<string | null | undefined>) {
  for (const id of new Set(ids.filter((x): x is string => !!x))) {
    try {
      await getStripe().subscriptions.cancel(id);
    } catch (err) {
      if ((err as { code?: string }).code === "resource_missing") continue;
      throw err;
    }
  }
}

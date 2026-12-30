import { Router, type Request, type Response } from "express";
import { z } from "zod";
import { eq } from "drizzle-orm";
import { emailEvents, type User } from "@shared/schema";
import { asyncHandler, rateLimit } from "../auth";
import { db } from "../db";
import { storage } from "../storage";
import { recordActivity } from "../activity";
import { maskEmail, optOutState, readUndo, recordEmailEvent, undoToken, verifyUnsubscribeToken, type PrefCategory } from "../email";
import { parseBody } from "./util";

/**
 * Public, no-login email preferences reached from the link in every email. The signed
 * token proves the person received mail at that address. Works for people without a
 * 10IS account too (outreach lists): their opt-out lives in email_events.
 */
export const emailPrefsRouter = Router();

const limit = rateLimit({ windowMs: 15 * 60_000, max: 60 });
const BAD_TOKEN = "This unsubscribe link isn't valid. Use the link from your most recent 10IS email.";
const categorySchema = z.enum(["marketing", "reminders", "all"]);

/**
 * The link never expires and gets forwarded with the email, so on its own it can only take people off
 * lists. Turning a list back on needs the undo handed to the page that just turned it off, or a
 * signed-in account. The undo only covers lists that were on, so it can't sign anyone up.
 */
async function statusFor(email: string, undo?: string) {
  const canResubscribe = readUndo(undo, email);
  const user = await storage.getUserByEmail(email);
  if (user) {
    const all = !!user.unsubscribedAt;
    return {
      email: maskEmail(email),
      hasAccount: true,
      unsubscribedAll: all,
      canResubscribe,
      undo,
      categories: { marketing: !all && user.emailMarketing, reminders: !all && user.reminderEnabled },
    };
  }
  const events = await db
    .select({ id: emailEvents.id, email: emailEvents.email, kind: emailEvents.kind, category: emailEvents.category, at: emailEvents.createdAt })
    .from(emailEvents)
    .where(eq(emailEvents.email, email));
  const s = optOutState(events).get(email) ?? { marketing: false, reminders: false, all: false };
  return {
    email: maskEmail(email),
    hasAccount: false,
    unsubscribedAll: s.all,
    canResubscribe,
    undo,
    // Without an account there's no reminder mail; product news is the only list.
    categories: { marketing: !s.all && !s.marketing, reminders: false },
  };
}

/** Apply an opt-out (or opt back in) for this address and log it. */
export async function applyPreference(email: string, category: PrefCategory, subscribe: boolean, source: string, user?: User) {
  const u = user ?? (await storage.getUserByEmail(email));
  if (u) {
    if (!subscribe) {
      if (category === "marketing") await storage.updateUser(u.id, { emailMarketing: false });
      else if (category === "reminders") await storage.updateUser(u.id, { reminderEnabled: false });
      else await storage.updateUser(u.id, { unsubscribedAt: new Date(), emailMarketing: false, reminderEnabled: false });
    } else {
      // Opting back in to anything lifts an earlier "unsubscribe from all".
      if (category === "marketing") await storage.updateUser(u.id, { emailMarketing: true, unsubscribedAt: null });
      else if (category === "reminders") await storage.updateUser(u.id, { reminderEnabled: true, unsubscribedAt: null });
      else await storage.updateUser(u.id, { unsubscribedAt: null, emailMarketing: true, reminderEnabled: true });
    }
  }
  await recordEmailEvent({ email, userId: u?.id ?? null, kind: subscribe ? "resubscribe" : "unsubscribe", category, source });
  await recordActivity(u?.id ?? null, subscribe ? "resubscribe" : "unsubscribe", { meta: { category, source } });
}

function tokenEmail(raw: unknown, res: Response): string | null {
  const email = verifyUnsubscribeToken(raw);
  if (!email) res.status(400).json({ message: BAD_TOKEN });
  return email;
}

emailPrefsRouter.get(
  "/api/email/unsubscribe",
  limit,
  asyncHandler(async (req, res) => {
    const email = tokenEmail(req.query.token, res);
    if (!email) return;
    res.setHeader("Cache-Control", "no-store");
    res.json(await statusFor(email));
  }),
);

const change = (subscribe: boolean) =>
  asyncHandler(async (req: Request, res: Response) => {
    const data = parseBody(z.object({ token: z.string().max(600), category: categorySchema, undo: z.string().max(1200).optional() }), req.body, res);
    if (!data) return;
    const email = tokenEmail(data.token, res);
    if (!email) return;
    const undoable = readUndo(data.undo, email);
    if (subscribe) {
      const lists = (["marketing", "reminders"] as const).filter((c) => undoable[c] && (data.category === "all" || data.category === c));
      if (!lists.length) {
        return res.status(403).json({ message: "To turn these emails back on, sign in to 10IS and use Account → Notifications, or email hello@10is.app." });
      }
      for (const c of lists) await applyPreference(email, c, true, "link");
      return res.json(await statusFor(email, data.undo));
    }
    // Remember what was on, plus anything this page already turned off a moment ago.
    const { categories: on } = await statusFor(email);
    const covers = (c: PrefCategory) => data.category === "all" || data.category === c;
    const undo = undoToken(email, {
      marketing: undoable.marketing || (on.marketing && covers("marketing")),
      reminders: undoable.reminders || (on.reminders && covers("reminders")),
    });
    await applyPreference(email, data.category, false, "link");
    res.json(await statusFor(email, undo));
  });

emailPrefsRouter.post("/api/email/unsubscribe", limit, change(false));
emailPrefsRouter.post("/api/email/resubscribe", limit, change(true));

/** RFC 8058: mail apps POST here (body "List-Unsubscribe=One-Click") with no page in between. */
emailPrefsRouter.post(
  "/api/email/unsubscribe/one-click",
  limit,
  asyncHandler(async (req, res) => {
    const email = tokenEmail(req.query.token, res);
    if (!email) return;
    await applyPreference(email, "all", false, "one-click");
    res.json({ success: true });
  }),
);

import crypto from "crypto";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { and, eq, isNull } from "drizzle-orm";
import { passwordResets } from "@shared/schema";
import { asyncHandler, publicUser, rateLimit, signIn } from "../auth";
import { db, pool } from "../db";
import { storage } from "../storage";
import { recordActivity } from "../activity";
import { appUrl, escapeHtml, mailer, sendEmail } from "../email";
import { log } from "../log";
import { parseBody } from "./util";

/**
 * Forgot / reset password. Also how v1 buyers (accounts created at checkout, with no
 * password) get into their account from any device. Only a SHA-256 of each token is
 * stored, links expire after an hour and work once, and the forgot endpoint answers
 * the same way whether or not the email has an account.
 */
export const passwordResetRouter = Router();

const RESET_TTL_MS = 60 * 60_000;
export const FORGOT_MESSAGE = "If there's a 10IS account for that email, we've sent a link to reset your password. It works for 1 hour.";
const BAD_LINK = "This reset link is invalid or has expired. Request a new one.";

export const hashResetToken = (token: string) => crypto.createHash("sha256").update(token).digest("hex");

const emailOf = (req: { body?: unknown }) => {
  const e = (req.body as { email?: unknown } | undefined)?.email;
  return typeof e === "string" ? e.trim().toLowerCase() : "";
};
const forgotByIp = rateLimit({ windowMs: 15 * 60_000, max: 5 });
const forgotByEmail = rateLimit({ windowMs: 15 * 60_000, max: 5, key: (req) => `forgot:${emailOf(req)}` });
const resetLimit = rateLimit({ windowMs: 15 * 60_000, max: 10 });

passwordResetRouter.post(
  "/api/auth/forgot",
  forgotByIp,
  forgotByEmail,
  asyncHandler(async (req, res) => {
    const data = parseBody(z.object({ email: z.string().trim().toLowerCase().email("Enter a valid email address").max(160) }), req.body, res);
    if (!data) return;
    const user = await storage.getUserByEmail(data.email);
    if (user) {
      const token = crypto.randomBytes(32).toString("base64url");
      // One live link at a time: earlier unused links stop working.
      await db.delete(passwordResets).where(and(eq(passwordResets.userId, user.id), isNull(passwordResets.usedAt)));
      await db.insert(passwordResets).values({ userId: user.id, tokenHash: hashResetToken(token), expiresAt: new Date(Date.now() + RESET_TTL_MS) });
      await recordActivity(user.id, "password_reset_requested");
      if (!mailer()) {
        log(`reset requested for user ${user.id} (email not configured)`, "auth");
      } else {
        const link = `${appUrl()}/reset-password?token=${encodeURIComponent(token)}`;
        const hi = user.firstName ? `Hi ${user.firstName},` : "Hi,";
        const action = user.passwordHash ? "reset your 10IS password" : "set a password for your 10IS account";
        await sendEmail({
          to: user.email,
          userId: user.id,
          category: "transactional",
          source: "password-reset",
          subject: user.passwordHash ? "Reset your 10IS password" : "Set your 10IS password",
          text: `${hi}\n\nUse this link to ${action}. It works once, for 1 hour:\n${link}\n\nIf you didn't ask for this, you can ignore this email; your password won't change.`,
          html: `<div style="font-family:system-ui,sans-serif;max-width:480px;margin:auto;color:#0E1411">
<p>${escapeHtml(hi)}</p><p>Use the button below to ${action}. It works once, for 1 hour.</p>
<p><a href="${link}" style="display:inline-block;background:#C8102E;color:#fff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">Choose a new password</a></p>
<p style="color:#5E665F;font-size:12px">If you didn't ask for this, you can ignore this email; your password won't change.</p></div>`,
        });
      }
    }
    res.json({ message: FORGOT_MESSAGE });
  }),
);

passwordResetRouter.post(
  "/api/auth/reset",
  resetLimit,
  asyncHandler(async (req, res) => {
    const data = parseBody(
      z.object({
        token: z.string().min(1, BAD_LINK).max(200),
        password: z.string().min(8, "Use at least 8 characters").max(200),
      }),
      req.body,
      res,
    );
    if (!data) return;
    const now = new Date();
    const [row] = await db.select().from(passwordResets).where(eq(passwordResets.tokenHash, hashResetToken(data.token)));
    if (!row || row.usedAt || row.expiresAt <= now) return res.status(400).json({ message: BAD_LINK });
    // Claim the link atomically so two tabs can't both use it.
    const claimed = await db
      .update(passwordResets)
      .set({ usedAt: now })
      .where(and(eq(passwordResets.id, row.id), isNull(passwordResets.usedAt)))
      .returning({ id: passwordResets.id });
    if (!claimed.length) return res.status(400).json({ message: BAD_LINK });

    const user = await storage.getUserById(row.userId);
    if (!user) return res.status(400).json({ message: BAD_LINK });
    const updated = await storage.updateUser(user.id, { passwordHash: await bcrypt.hash(data.password, 12) });
    await db.delete(passwordResets).where(and(eq(passwordResets.userId, user.id), isNull(passwordResets.usedAt)));

    // Sign out every other device that was signed in as this person.
    if (pool) {
      try {
        await pool.query(`DELETE FROM user_sessions WHERE sess->>'userId' = $1 OR lower(sess->>'email') = $2`, [String(user.id), user.email]);
      } catch (err) {
        console.error("[auth] failed to clear sessions after reset:", err);
      }
    }
    await signIn(req, updated);
    await recordActivity(user.id, "password_reset");
    res.json(publicUser(updated));
  }),
);

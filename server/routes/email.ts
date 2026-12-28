import { Router } from "express";
import { desc, eq, sql } from "drizzle-orm";
import { asyncHandler, currentUser, rateLimit, requireAdmin } from "../auth";
import { mailer } from "../email";
import { pause } from "../email/send";
import { emailConfig } from "../email/config";
import { db } from "../db";
import { discountCodes, emailSends, users } from "@shared/schema";
import { runEmailProgram } from "../email/program";
import { previewEmails } from "../email/previews";
import { nudgeBlocked, nudgeStatus, runRemindersOn } from "../email/reminders-on";

export const emailRouter = Router();

// ─── Cron + admin ───────────────────────────────────────────────────────────

/** For an outside scheduler. The server already runs this every five minutes by itself. */
emailRouter.post(
  "/api/cron/emails",
  asyncHandler(async (req, res) => {
    if (!process.env.CRON_SECRET || req.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
      return res.status(401).json({ message: "Unauthorized" });
    }
    res.json(await runEmailProgram());
  }),
);

/** Every email, rendered with sample data, so the team can see exactly what members get. */
emailRouter.get(
  "/api/admin/emails",
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const [sends, codes] = await Promise.all([
      db
        .select({ kind: emailSends.kind, template: emailSends.template, status: emailSends.status, n: sql<number>`count(*)::int` })
        .from(emailSends)
        .groupBy(emailSends.kind, emailSends.template, emailSends.status),
      db
        .select({ kind: discountCodes.kind, status: discountCodes.status, n: sql<number>`count(*)::int` })
        .from(discountCodes)
        .groupBy(discountCodes.kind, discountCodes.status),
    ]);
    res.json({ previews: previewEmails().map((p) => ({ id: p.id, name: p.name, subject: p.email.subject })), sends, codes });
  }),
);

emailRouter.get(
  "/api/admin/emails/preview/:id",
  requireAdmin,
  asyncHandler(async (req, res) => {
    const found = previewEmails().find((p) => p.id === req.params.id);
    if (!found) return res.status(404).json({ message: "No such email" });
    // Email HTML is self-contained; relax the app's CSP so the preview shows its styles and logo.
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' https://10is.app");
    res.type(req.query.format === "text" ? "text/plain" : "html").send(req.query.format === "text" ? found.email.text : found.email.html);
  }),
);

/** Every code handed out, for matching hevini.com orders back to 10IS members. */
emailRouter.get(
  "/api/admin/discount-codes.csv",
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const rows = await db
      .select({
        code: discountCodes.code,
        kind: discountCodes.kind,
        audience: discountCodes.audience,
        status: discountCodes.status,
        createdAt: discountCodes.createdAt,
        revokedAt: discountCodes.revokedAt,
        error: discountCodes.error,
        email: users.email,
      })
      .from(discountCodes)
      .leftJoin(users, eq(users.id, discountCodes.userId))
      .orderBy(desc(discountCodes.createdAt));
    const cell = (v: unknown) => {
      const s = v instanceof Date ? v.toISOString() : String(v ?? "");
      return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s;
    };
    const csv = [
      "code,kind,audience,status,created_at,revoked_at,error,member_email",
      ...rows.map((r) => [r.code, r.kind, r.audience, r.status, r.createdAt, r.revokedAt, r.error, r.email ?? "(account deleted)"].map(cell).join(",")),
    ].join("\n");
    res.setHeader("Content-Disposition", 'attachment; filename="10is-hevini-codes.csv"');
    res.type("text/csv").send(csv);
  }),
);

// ─── "Your reminders are off": one email, sent once, by hand ────────────────

/** Never from a developer's machine, even with a real key in .env. */
const nudgeSender = () => (process.env.NODE_ENV === "development" ? null : mailer());

emailRouter.get(
  "/api/admin/emails/reminders-on",
  requireAdmin,
  asyncHandler(async (_req, res) => {
    const s = await nudgeStatus();
    res.json({ ready: s.ready.length, waiting: s.waiting, sent: s.sent, turnedOn: s.turnedOn, blocked: nudgeBlocked() ?? (nudgeSender() ? null : "no-sender") });
  }),
);

/** `expect` is the number the admin saw. If it has changed, nothing goes out and they see the new number first. */
emailRouter.post(
  "/api/admin/emails/reminders-on",
  requireAdmin,
  rateLimit({ windowMs: 10 * 60_000, max: 5 }),
  asyncHandler(async (req, res) => {
    const expect = req.body?.expect;
    if (!Number.isInteger(expect) || expect < 1) return res.status(400).json({ message: "Say how many people you expect it to go to." });
    const send = nudgeSender();
    if (nudgeBlocked() || !send) return res.status(503).json({ message: "Email isn't set up here, so nothing was sent." });
    const { ready } = await nudgeStatus();
    if (ready.length !== expect) return res.status(409).json({ message: `The number changed from ${expect} to ${ready.length}. Nothing was sent. Check it and press again.` });
    res.json(await runRemindersOn({ send, pauseMs: process.env.NODE_ENV === "test" ? 0 : 600 }));
  }),
);

/**
 * Sends every email design, with sample data, to the signed-in admin's own address, so the
 * team can see them in a real inbox (Gmail, Apple Mail, Outlook) before members do.
 * Only ever goes to the admin who pressed the button. Marked "[Test]" and never logged as a send.
 */
emailRouter.post(
  "/api/admin/emails/send-test",
  requireAdmin,
  rateLimit({ windowMs: 10 * 60_000, max: 3 }),
  asyncHandler(async (req, res) => {
    const send = mailer();
    if (!send) return res.status(503).json({ message: "Email isn't set up: RESEND_API_KEY is missing." });
    const to = currentUser(req).email;
    const stamp = Date.now();
    let sent = 0;
    const failed: string[] = [];
    for (const p of previewEmails()) {
      try {
        await send({
          to,
          subject: `[Test] ${p.email.subject}`,
          html: p.email.html,
          text: p.email.text,
          tags: [{ name: "category", value: "test" }],
          idempotencyKey: `${emailConfig.keyScope}/test/${stamp}/${p.id}`,
        });
        sent++;
      } catch (err) {
        failed.push(`${p.name}: ${(err as Error).message.slice(0, 120)}`);
      }
      await pause(process.env.NODE_ENV === "test" ? 0 : 600);
    }
    res.json({ to, sent, failed });
  }),
);

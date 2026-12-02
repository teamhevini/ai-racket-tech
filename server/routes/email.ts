import { Router, type Response } from "express";
import { z } from "zod";
import { desc, eq, sql } from "drizzle-orm";
import { asyncHandler, currentUser, requireAdmin, requireAuth } from "../auth";
import { db } from "../db";
import { discountCodes, emailSends, users } from "@shared/schema";
import { storage } from "../storage";
import { parseBody } from "./util";
import { readUnsubscribeToken, unsubscribeToken, type EmailList } from "../email/tokens";
import { C, esc } from "../email/layout";
import { emailConfig } from "../email/config";
import { runEmailProgram } from "../email/program";
import { previewEmails } from "../email/previews";

export const emailRouter = Router();

const LIST_NAME: Record<EmailList, string> = {
  onboarding: "welcome emails",
  weekly: "the weekly email",
  reminders: "restring reminder emails",
  all: "all 10IS emails",
};

const DONE: Record<EmailList, string> = {
  onboarding: "No more welcome emails.",
  weekly: "No more weekly emails.",
  reminders: "No more reminder emails.",
  all: "No more emails from 10IS.",
};

async function applyUnsubscribe(userId: number, list: EmailList, on = false) {
  const patch =
    list === "onboarding"
      ? { onboardingEmails: on }
      : list === "weekly"
        ? { weeklyEmails: on }
        : list === "reminders"
          ? { reminderEnabled: on }
          : { onboardingEmails: on, weeklyEmails: on, reminderEnabled: on };
  const [row] = await db.update(users).set(patch).where(eq(users.id, userId)).returning({ id: users.id });
  return !!row;
}

function page(res: Response, status: number, o: { title: string; body: string }) {
  res.status(status).type("html").setHeader("Cache-Control", "no-store");
  res.setHeader("X-Robots-Tag", "noindex");
  res.send(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(o.title)} · 10IS</title>
<style>
body{margin:0;background:${C.bg};color:${C.ink};font:16px/1.55 -apple-system,BlinkMacSystemFont,'Inter Tight','Segoe UI',Roboto,Helvetica,Arial,sans-serif}
main{max-width:440px;margin:0 auto;padding:40px 16px}
.card{background:#fff;border:1px solid ${C.line};border-radius:24px;padding:28px 22px}
.logo{font-weight:800;font-size:22px;letter-spacing:-.02em;margin:0 0 24px 6px;color:${C.ink}}
.logo small{font-weight:500;font-size:12px;color:${C.muted};margin-left:6px}
h1{font:400 30px/1.15 'Instrument Serif',Georgia,serif;margin:0 0 12px}
p{margin:0 0 16px;color:${C.muted}}
button,.btn{display:block;width:100%;box-sizing:border-box;border:2px solid ${C.red};background:${C.red};color:#fff;font-family:inherit;font-weight:600;font-size:16px;line-height:20px;padding:13px 20px;border-radius:999px;cursor:pointer;text-align:center;text-decoration:none;margin:0 0 10px}
button.ghost,.btn.ghost{background:#fff;color:${C.ink};border-color:${C.ink}}
form{margin:0}
.fine{font-size:13px;margin-top:18px}
a{color:${C.red}}
</style></head><body><main><p class="logo">10IS<small>by Hevini</small></p><div class="card">${o.body}</div>
<p class="fine" style="text-align:center">Questions? Just reply to any 10IS email, or write to <a href="mailto:contact@hevini.com">contact@hevini.com</a>.</p></main></body></html>`);
}

function badLink(res: Response) {
  page(res, 400, {
    title: "Link not recognised",
    body: `<h1>That link didn't work.</h1><p>It may have been cut short by your mail app. You can turn any email off in your account settings.</p><a class="btn" href="${esc(emailConfig.appUrl)}/account?tab=notifications">Email settings</a>`,
  });
}

/** The page behind the "Unsubscribe" link in every email. Asks first, so link scanners can't unsubscribe anyone. */
emailRouter.get(
  "/email/unsubscribe",
  asyncHandler(async (req, res) => {
    const t = readUnsubscribeToken(req.query.t);
    if (!t) return badLink(res);
    const user = await storage.getUserById(t.userId);
    if (!user) return badLink(res);
    const token = esc(String(req.query.t));
    const all = unsubscribeToken(t.userId, "all");
    page(res, 200, {
      title: "Unsubscribe",
      body: `<h1>Unsubscribe from ${esc(LIST_NAME[t.list])}?</h1>
<p>For ${esc(user.email)}. You'll still get emails about bookings you make.</p>
<form method="post" action="/email/unsubscribe?t=${token}"><button type="submit">Unsubscribe</button></form>
${t.list !== "all" ? `<form method="post" action="/email/unsubscribe?t=${esc(all)}"><button type="submit" class="ghost">Unsubscribe from all 10IS emails</button></form>` : ""}`,
    });
  }),
);

/**
 * Both the button above and the one-click unsubscribe from Gmail/Yahoo/Apple Mail (RFC 8058),
 * which POSTs "List-Unsubscribe=One-Click" here with no cookies.
 */
emailRouter.post(
  "/email/unsubscribe",
  asyncHandler(async (req, res) => {
    const t = readUnsubscribeToken(req.query.t);
    const oneClick = req.body?.["List-Unsubscribe"] === "One-Click";
    if (!t) return oneClick ? res.status(400).end() : badLink(res);
    const resubscribe = req.body?.resubscribe === "1";
    const ok = await applyUnsubscribe(t.userId, t.list, resubscribe);
    if (oneClick) return res.status(ok ? 200 : 404).end();
    if (!ok) return badLink(res);
    const token = esc(String(req.query.t));
    if (resubscribe) {
      return page(res, 200, {
        title: "Subscribed",
        body: `<h1>You're back in.</h1><p>Good to have you. You'll get ${esc(LIST_NAME[t.list])} again.</p><a class="btn ghost" href="${esc(emailConfig.appUrl)}">Open 10IS</a>`,
      });
    }
    page(res, 200, {
      title: "Unsubscribed",
      body: `<h1>Done. ${esc(DONE[t.list])}</h1>
<p>Sorry to see them go. Changed your mind? One tap brings them back.</p>
<form method="post" action="/email/unsubscribe?t=${token}"><input type="hidden" name="resubscribe" value="1"><button type="submit" class="ghost">Undo, keep sending them</button></form>
<a class="btn ghost" href="${esc(emailConfig.appUrl)}/account?tab=notifications">All email settings</a>`,
    });
  }),
);

// ─── Signed-in preferences ──────────────────────────────────────────────────

emailRouter.patch(
  "/api/account/email-preferences",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(z.object({ onboardingEmails: z.boolean().optional(), weeklyEmails: z.boolean().optional() }), req.body, res);
    if (!data) return;
    const updated = await storage.updateUser(user.id, data);
    res.json({ onboardingEmails: updated.onboardingEmails, weeklyEmails: updated.weeklyEmails });
  }),
);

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
    // Email HTML is self-contained; relax the app's CSP so the preview shows its web font.
    res.setHeader("Content-Security-Policy", "default-src 'none'; style-src 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com");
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

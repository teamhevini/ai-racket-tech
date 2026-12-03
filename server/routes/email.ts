import { Router } from "express";
import { desc, eq, sql } from "drizzle-orm";
import { asyncHandler, requireAdmin } from "../auth";
import { db } from "../db";
import { discountCodes, emailSends, users } from "@shared/schema";
import { runEmailProgram } from "../email/program";
import { previewEmails } from "../email/previews";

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
      db.select({ status: discountCodes.status, n: sql<number>`count(*)::int` }).from(discountCodes).groupBy(discountCodes.status),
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
      .select({ code: discountCodes.code, audience: discountCodes.audience, status: discountCodes.status, createdAt: discountCodes.createdAt, email: users.email })
      .from(discountCodes)
      .leftJoin(users, eq(users.id, discountCodes.userId))
      .orderBy(desc(discountCodes.createdAt));
    const cell = (v: unknown) => {
      const s = v instanceof Date ? v.toISOString() : String(v ?? "");
      return /[",\n]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s;
    };
    const csv = ["code,audience,status,created_at,member_email", ...rows.map((r) => [r.code, r.audience, r.status, r.createdAt, r.email ?? "(account deleted)"].map(cell).join(","))].join("\n");
    res.setHeader("Content-Disposition", 'attachment; filename="10is-hevini-codes.csv"');
    res.type("text/csv").send(csv);
  }),
);

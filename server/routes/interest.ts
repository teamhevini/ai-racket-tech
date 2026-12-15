import { Router } from "express";
import { and, eq, isNull } from "drizzle-orm";
import { contactRequests, courtWaitlist, type ContactRequest } from "@shared/schema";
import { adminLabel, contactRequestSchema } from "@shared/contact-form";
import { SUPPORT_EMAIL } from "@shared/contact";
import { asyncHandler, currentUser, loadUser, rateLimit, requireAuth } from "../auth";
import { db } from "../db";
import { mailer, type MailSender } from "../email";
import { scopedKey } from "../email/config";
import { parseBody } from "./util";

/** The court booking waitlist and the contact form: two ways people tell us what they want. */
export const interestRouter = Router();

// ─── "Tell me when it opens" (court booking preview) ────────────────────────

interestRouter.get(
  "/api/courts/waitlist",
  requireAuth,
  asyncHandler(async (req, res) => {
    const [row] = await db.select().from(courtWaitlist).where(eq(courtWaitlist.userId, currentUser(req).id));
    res.json({ joined: !!row });
  }),
);

interestRouter.put(
  "/api/courts/waitlist",
  requireAuth,
  asyncHandler(async (req, res) => {
    await db.insert(courtWaitlist).values({ userId: currentUser(req).id }).onConflictDoNothing();
    res.json({ joined: true });
  }),
);

interestRouter.delete(
  "/api/courts/waitlist",
  requireAuth,
  asyncHandler(async (req, res) => {
    await db.delete(courtWaitlist).where(eq(courtWaitlist.userId, currentUser(req).id));
    res.json({ joined: false });
  }),
);

// ─── Contact form ───────────────────────────────────────────────────────────

interestRouter.post(
  "/api/contact",
  rateLimit({ windowMs: 15 * 60_000, max: 5, key: (req) => `contact:${req.ip}` }),
  asyncHandler(async (req, res) => {
    const data = parseBody(contactRequestSchema, req.body, res);
    if (!data) return;
    // A bot filled in the hidden field: say thanks and keep nothing.
    if (data.company_site) return res.status(201).json({ received: true });
    const { company_site: _bot, ...row } = data;
    const user = await loadUser(req);
    const [saved] = await db.insert(contactRequests).values({ ...row, userId: user?.id ?? null }).returning();
    // It's saved and shows in admin, so a mail problem never reaches the person who wrote.
    notifyTeam(saved).catch((err) => console.error("[contact] notify failed:", err));
    res.status(201).json({ received: true });
  }),
);

/**
 * Email our own inbox about a new request. Only ever to SUPPORT_EMAIL, and a dry run in
 * development even when a Resend key is set. The claim on notified_at plus the idempotency
 * key keep it to one email per request.
 */
export async function notifyTeam(r: ContactRequest, opts: { send?: MailSender | null } = {}): Promise<"sent" | "dry-run" | "taken"> {
  const send = opts.send !== undefined ? opts.send : process.env.NODE_ENV === "development" ? null : mailer();
  if (!send) {
    console.log(`[contact] request ${r.id} saved; no email sent (dry run)`);
    return "dry-run";
  }
  const claimed = await db
    .update(contactRequests)
    .set({ notifiedAt: new Date() })
    .where(and(eq(contactRequests.id, r.id), isNull(contactRequests.notifiedAt)))
    .returning({ id: contactRequests.id });
  if (!claimed.length) return "taken";
  const lines = [
    `Business: ${adminLabel(r.businessType)}`,
    `Wants to: ${adminLabel(r.need)}`,
    `Size: ${adminLabel(r.size)}`,
    `Reply to: ${r.email}`,
    ...(r.note ? ["", r.note] : []),
  ];
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  await send({
    to: SUPPORT_EMAIL,
    subject: `Contact form: ${adminLabel(r.need)} (${adminLabel(r.businessType)})`,
    text: lines.join("\n"),
    html: `<p>${lines.map(esc).join("<br>").replace(/\n/g, "<br>")}</p>`,
    idempotencyKey: scopedKey(`contact-request-${r.id}`),
    tags: [{ name: "type", value: "contact-request" }],
  });
  return "sent";
}

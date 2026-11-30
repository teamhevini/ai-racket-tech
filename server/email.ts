import crypto from "crypto";
import { emailEvents } from "@shared/schema";
import { db } from "./db";

/**
 * Shared mail helper: sends through Resend when RESEND_API_KEY is set, records every
 * send in email_events, and signs the unsubscribe links every non-transactional
 * email carries (RFC 8058 one-click headers included).
 */

export type EmailCategory = "transactional" | "reminders" | "marketing";
export type PrefCategory = "marketing" | "reminders" | "all";
export const PREF_CATEGORIES: PrefCategory[] = ["marketing", "reminders", "all"];

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  headers?: Record<string, string>;
}
export type MailSender = (email: MailMessage) => Promise<void>;

export const resendMail: MailSender = async (email) => {
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      from: process.env.REMINDER_FROM_EMAIL ?? "10IS <reminders@10is.app>",
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
      ...(email.headers && Object.keys(email.headers).length ? { headers: email.headers } : {}),
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${await res.text()}`);
};

let testSender: MailSender | null = null;
/** Tests capture outgoing mail here instead of calling Resend. Pass null to reset. */
export function setSenderForTests(sender: MailSender | null) {
  testSender = sender;
}

/** The sender in effect, or null when email isn't configured. */
export function mailer(): MailSender | null {
  return testSender ?? (process.env.RESEND_API_KEY ? resendMail : null);
}

export const appUrl = () => (process.env.APP_URL ?? "https://10is.app").replace(/\/$/, "");

// ─── Unsubscribe tokens ─────────────────────────────────────────────────────

const secret = () => process.env.SESSION_SECRET || "dev-secret-change-in-prod";
const b64 = (s: string | Buffer) => Buffer.from(s).toString("base64url");
const sign = (email: string) => crypto.createHmac("sha256", secret()).update(`unsubscribe:${email}`).digest();

/** A token that proves the holder received mail at this address. Never expires. */
export function unsubscribeToken(email: string): string {
  const e = email.trim().toLowerCase();
  return `${b64(e)}.${b64(sign(e))}`;
}

/** The email a token was issued for, or null if it was tampered with. Constant-time. */
export function verifyUnsubscribeToken(token: unknown): string | null {
  if (typeof token !== "string" || token.length > 600) return null;
  const [p, s, extra] = token.split(".");
  if (!p || !s || extra !== undefined) return null;
  let email: string;
  let given: Buffer;
  try {
    email = Buffer.from(p, "base64url").toString("utf8");
    given = Buffer.from(s, "base64url");
  } catch {
    return null;
  }
  if (!email.includes("@") || email !== email.toLowerCase()) return null;
  const expected = sign(email);
  if (given.length !== expected.length || !crypto.timingSafeEqual(given, expected)) return null;
  return email;
}

export function unsubscribeUrl(email: string, category: PrefCategory) {
  return `${appUrl()}/unsubscribe?token=${encodeURIComponent(unsubscribeToken(email))}&c=${category}`;
}

export function oneClickUrl(email: string) {
  return `${appUrl()}/api/email/unsubscribe/one-click?token=${encodeURIComponent(unsubscribeToken(email))}`;
}

/** RFC 8058 headers so mail apps show a native one-click "Unsubscribe". */
export function listUnsubscribeHeaders(email: string): Record<string, string> {
  return { "List-Unsubscribe": `<${oneClickUrl(email)}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" };
}

/** j***@gmail.com — enough to recognise, not enough to harvest. */
export function maskEmail(email: string): string {
  const [local, domain] = email.split("@");
  if (!domain) return "***";
  return `${local.slice(0, 1)}***@${domain}`;
}

// ─── Event log ──────────────────────────────────────────────────────────────

export type EmailEventKind = "sent" | "unsubscribe" | "resubscribe" | "subscribe";

/** Never throws: logging must not break the send or the unsubscribe. */
export async function recordEmailEvent(e: { email: string; userId?: number | null; kind: EmailEventKind; category: string; source?: string | null; at?: Date }) {
  try {
    await db.insert(emailEvents).values({
      email: e.email.trim().toLowerCase(),
      userId: e.userId ?? null,
      kind: e.kind,
      category: e.category,
      source: e.source ?? null,
      ...(e.at ? { createdAt: e.at } : {}),
    });
  } catch (err) {
    console.error(`[email] failed to record ${e.kind}:`, err);
  }
}

/**
 * Replay unsubscribe/resubscribe events into the current opt-out state per address.
 * An "all" unsubscribe opts out of every category until a resubscribe reverses it.
 */
export function optOutState(events: Array<{ email: string; kind: string; category: string; at: Date; id?: number }>) {
  const sorted = [...events]
    .filter((e) => e.kind !== "sent")
    .sort((a, b) => a.at.getTime() - b.at.getTime() || (a.id ?? 0) - (b.id ?? 0));
  const state = new Map<string, { marketing: boolean; reminders: boolean; all: boolean }>();
  for (const e of sorted) {
    const s = state.get(e.email) ?? { marketing: false, reminders: false, all: false };
    const out = e.kind === "unsubscribe";
    if (e.category === "all") {
      s.all = out;
      if (!out) {
        s.marketing = false;
        s.reminders = false;
      }
    } else if (e.category === "marketing" || e.category === "reminders") {
      s[e.category] = out;
      if (!out) s.all = false;
    }
    state.set(e.email, s);
  }
  return state;
}

// ─── Sending ────────────────────────────────────────────────────────────────

export interface OutgoingEmail extends MailMessage {
  category: EmailCategory;
  userId?: number | null;
  source?: string;
}

export async function sendEmail(e: OutgoingEmail): Promise<{ sent: boolean }> {
  const send = mailer();
  if (!send) return { sent: false };
  const headers = { ...(e.headers ?? {}), ...(e.category === "transactional" ? {} : listUnsubscribeHeaders(e.to)) };
  try {
    await send({ to: e.to, subject: e.subject, text: e.text, html: e.html, headers });
  } catch (err) {
    console.error(`[email] send failed (${e.category}):`, err);
    return { sent: false };
  }
  await recordEmailEvent({ email: e.to, userId: e.userId, kind: "sent", category: e.category, source: e.source ?? null });
  return { sent: true };
}

export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

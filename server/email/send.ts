import { emailConfig } from "./config";

/**
 * One way out for every email: Resend, from contact@hevini.com, replies to contact@hevini.com.
 *
 * Without RESEND_API_KEY nothing is sent; callers log what they would have sent instead.
 */

export interface OutgoingEmail {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Extra headers, e.g. List-Unsubscribe for one-click unsubscribe. */
  headers?: Record<string, string>;
  /** Resend refuses a second email with the same key for 24 hours: a crash mid-send can't double-send. */
  idempotencyKey?: string;
  /** Shows up in Resend's dashboard to filter by email type. */
  tags?: Array<{ name: string; value: string }>;
}

export type Sender = (email: OutgoingEmail) => Promise<{ id?: string } | void>;

export const resendSender: Sender = async (email) => {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
    "Content-Type": "application/json",
  };
  if (email.idempotencyKey) headers["Idempotency-Key"] = email.idempotencyKey.slice(0, 256);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers,
    body: JSON.stringify({
      from: emailConfig.from,
      reply_to: emailConfig.replyTo,
      to: email.to,
      subject: email.subject,
      text: email.text,
      html: email.html,
      headers: email.headers,
      tags: email.tags,
    }),
  });
  if (!res.ok) throw new Error(`Resend ${res.status}: ${(await res.text()).slice(0, 300)}`);
  const body = (await res.json().catch(() => ({}))) as { id?: string };
  return { id: body.id };
};

/** The live sender when Resend is configured, otherwise null (dry run). */
export function defaultSender(): Sender | null {
  return process.env.RESEND_API_KEY ? resendSender : null;
}

/** Resend allows a handful of requests a second; pause between bulk sends to stay well under it. */
export const pause = (ms: number) => (ms > 0 ? new Promise((r) => setTimeout(r, ms)) : Promise.resolve());

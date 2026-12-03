import crypto from "crypto";
import { emailConfig } from "./config";

/**
 * Signed unsubscribe links. The link itself proves who it's for, so people can
 * unsubscribe without logging in, and nobody can unsubscribe someone else.
 */

export const EMAIL_LISTS = ["onboarding", "weekly", "reminders", "all"] as const;
export type EmailList = (typeof EMAIL_LISTS)[number];

function sign(payload: string) {
  return crypto.createHmac("sha256", emailConfig.tokenSecret).update(`unsubscribe:${payload}`).digest("base64url").slice(0, 22);
}

export function unsubscribeToken(userId: number, list: EmailList): string {
  const payload = `${userId}.${list}`;
  return `${payload}.${sign(payload)}`;
}

export function readUnsubscribeToken(token: unknown): { userId: number; list: EmailList } | null {
  if (typeof token !== "string" || token.length > 120) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [id, list, sig] = parts;
  const userId = Number(id);
  if (!Number.isInteger(userId) || userId <= 0) return null;
  if (!(EMAIL_LISTS as readonly string[]).includes(list)) return null;
  const expected = sign(`${id}.${list}`);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  return { userId, list: list as EmailList };
}

export function unsubscribeUrl(userId: number, list: EmailList) {
  return `${emailConfig.appUrl}/email/unsubscribe?t=${encodeURIComponent(unsubscribeToken(userId, list))}`;
}

/** RFC 8058 one-click headers. Gmail and Yahoo show an "Unsubscribe" button next to the sender. */
export function unsubscribeHeaders(userId: number, list: EmailList): Record<string, string> {
  return {
    "List-Unsubscribe": `<${unsubscribeUrl(userId, list)}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

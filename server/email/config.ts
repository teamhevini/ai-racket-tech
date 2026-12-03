/**
 * Every email 10IS sends comes from one place: contact@hevini.com, with replies going back to it.
 * Settings live here so the sender, the schedule and the copy never disagree.
 */

export const SENDER_ADDRESS = "contact@hevini.com";
export const SENDER_NAME = "10IS by Hevini";

const env = (k: string) => process.env[k]?.trim() || undefined;

export const emailConfig = {
  /** "10IS by Hevini <contact@hevini.com>". EMAIL_FROM only exists to rename the sender, not to change the address. */
  get from() {
    return env("EMAIL_FROM") ?? `${SENDER_NAME} <${SENDER_ADDRESS}>`;
  },
  get replyTo() {
    return env("EMAIL_REPLY_TO") ?? SENDER_ADDRESS;
  },
  get appUrl() {
    return (env("APP_URL") ?? "https://10is.app").replace(/\/$/, "");
  },
  get shopUrl() {
    return (env("HEVINI_SHOP_URL") ?? "https://hevini.com").replace(/\/$/, "");
  },
  /** Shown in the welcome email. Must match the discount set up in the hevini.com Shopify admin. */
  get discountPercent() {
    const n = Number(env("HEVINI_DISCOUNT_PERCENT") ?? 15);
    return Number.isFinite(n) && n > 0 && n < 100 ? Math.round(n) : 15;
  },
  /** US anti-spam law (CAN-SPAM) needs a real postal address in every marketing email. */
  get postalAddress() {
    return env("COMPANY_POSTAL_ADDRESS");
  },
  /** Only people who joined on or after this date get the welcome series (not v1 members). */
  get programStart() {
    const d = new Date(env("EMAIL_PROGRAM_START") ?? "2026-12-01T00:00:00Z");
    return Number.isNaN(d.getTime()) ? new Date("2026-12-01T00:00:00Z") : d;
  },
  /** Weekly email: day 0–6 (Sunday = 0) and hour, in EMAIL_TIMEZONE. Default Thursday 8am Eastern. */
  get weeklyDay() {
    const n = Number(env("WEEKLY_EMAIL_DAY") ?? 4);
    return Number.isInteger(n) && n >= 0 && n <= 6 ? n : 4;
  },
  get weeklyHour() {
    const n = Number(env("WEEKLY_EMAIL_HOUR") ?? 8);
    return Number.isInteger(n) && n >= 0 && n <= 23 ? n : 8;
  },
  get timeZone() {
    const tz = env("EMAIL_TIMEZONE") ?? "America/New_York";
    try {
      new Intl.DateTimeFormat("en-US", { timeZone: tz });
      return tz;
    } catch {
      return "America/New_York";
    }
  },
  /**
   * The weekly email only goes to people who opted in under the current sign-up wording
   * ("tips, a weekly string check and member offers"). Earlier opt-ins were for "occasional
   * product news", which isn't the same promise.
   */
  get weeklyConsentFrom() {
    const d = new Date(env("WEEKLY_CONSENT_FROM") ?? "2026-12-03T00:00:00Z");
    return Number.isNaN(d.getTime()) ? new Date("2026-12-03T00:00:00Z") : d;
  },
  /** Prefix for Resend idempotency keys, so a staging copy sharing the Resend account can't collide with production. */
  get keyScope() {
    try {
      return new URL(this.appUrl).host;
    } catch {
      return "10is";
    }
  },
};

export const scopedKey = (key: string) => `${emailConfig.keyScope}/${key}`;

/** Addresses that can never receive mail. Sending to them only hurts our sender reputation. */
export function isDeliverable(email: string | null | undefined): email is string {
  if (!email || !email.includes("@")) return false;
  const domain = email.split("@").pop()!.toLowerCase();
  if (["example.com", "example.org", "example.net"].includes(domain)) return false;
  return !/\.(test|invalid|localhost|example|local)$/.test(domain);
}

/**
 * Signup source: the utm_source / utm_medium / utm_campaign a visitor first landed with.
 *
 * Used on both sides: the browser cleans values before remembering them, and the server
 * cleans them again before storing them on the account (never trust the client).
 * Values are short, lowercase campaign labels. Anything that looks like personal data
 * (an email address, a phone number, a long digit run) is dropped, not stored.
 */

export const SIGNUP_SOURCE_MAX = 80;
/** First touch is remembered on the device for this long. */
export const SIGNUP_SOURCE_TTL_MS = 30 * 24 * 60 * 60 * 1000;

export interface SignupSource {
  source: string | null;
  medium: string | null;
  campaign: string | null;
}

/** Letters, digits and the separators campaign tools use. No "@", no spaces runs, no markup. */
const ALLOWED = /^[a-z0-9][a-z0-9 ._\-+/:|()]*$/;

/** Clean one UTM value. Returns null for anything empty, too odd, or possibly personal. */
export function cleanUtm(v: unknown): string | null {
  if (typeof v !== "string") return null;
  let s = v.normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");
  if (!s) return null;
  if (s.length > SIGNUP_SOURCE_MAX) s = s.slice(0, SIGNUP_SOURCE_MAX).trim();
  if (!ALLOWED.test(s)) return null;
  // Personal data guard: emails are already out (no "@"). Drop phone-like runs: 10+ digits
  // joined only by phone separators. Dates in campaign names ("bf-2026-11-27") stay.
  for (const run of s.match(/[\d ().\-+]+/g) ?? []) if (run.replace(/\D/g, "").length >= 10) return null;
  return s;
}

/** Clean a whole source object. Returns null when nothing usable is left. */
export function cleanSignupSource(v: unknown): SignupSource | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const out: SignupSource = { source: cleanUtm(o.source), medium: cleanUtm(o.medium), campaign: cleanUtm(o.campaign) };
  return out.source || out.medium || out.campaign ? out : null;
}

/** Label for reports: accounts with no UTM are "direct / unknown". */
export const NO_SOURCE = "(direct / unknown)";

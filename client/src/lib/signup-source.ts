import { SIGNUP_SOURCE_TTL_MS, cleanSignupSource, type SignupSource } from "@shared/signup-source";

/**
 * Remember the first utm_source / utm_medium / utm_campaign a visitor lands with, for 30
 * days on this device (first touch wins), and send it with signup so the account records
 * which campaign brought it. Storage can be blocked or cleared: every access is guarded
 * and the app works the same without it.
 */

const KEY = "10is.signupSource";

interface Stored extends SignupSource {
  at: number;
}

function read(): Stored | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as Partial<Stored>;
    if (typeof v.at !== "number" || Date.now() - v.at > SIGNUP_SOURCE_TTL_MS) {
      window.localStorage.removeItem(KEY);
      return null;
    }
    const clean = cleanSignupSource(v);
    return clean ? { ...clean, at: v.at } : null;
  } catch {
    return null;
  }
}

/** Call once on page load. Keeps an unexpired first touch; otherwise saves this visit's UTMs. */
export function captureSignupSource(search: string = window.location.search) {
  try {
    const p = new URLSearchParams(search);
    const found = cleanSignupSource({ source: p.get("utm_source"), medium: p.get("utm_medium"), campaign: p.get("utm_campaign") });
    if (!found || read()) return;
    window.localStorage.setItem(KEY, JSON.stringify({ ...found, at: Date.now() } satisfies Stored));
  } catch {
    /* storage blocked: nothing to remember */
  }
}

/** The remembered first touch, for the signup request body. Undefined when there is none. */
export function signupSourceForRequest(): SignupSource | undefined {
  const v = read();
  return v ? { source: v.source, medium: v.medium, campaign: v.campaign } : undefined;
}

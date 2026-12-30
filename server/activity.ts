import { eq } from "drizzle-orm";
import { activityEvents, users, type User } from "@shared/schema";
import { db } from "./db";
import type { Place } from "./geo";

export type ActivityKind =
  | "signup"
  | "login"
  | "stringer_search"
  | "password_reset_requested"
  | "password_reset"
  | "location_set"
  | "unsubscribe"
  | "resubscribe"
  | "plan_change"
  /** An admin flipped a shop's listing switches (hidden / run by the 10IS team). */
  | "admin_shop_update";

/**
 * Record something a person did, for the command centre. Never throws: analytics
 * must not break the thing being measured. Location is city-level only.
 */
export async function recordActivity(
  userId: number | null | undefined,
  kind: ActivityKind,
  opts: { place?: (Pick<Place, "city" | "state" | "zip"> & { country?: string | null }) | null; meta?: Record<string, string | number | boolean | null>; at?: Date } = {},
): Promise<void> {
  try {
    await db.insert(activityEvents).values({
      userId: userId ?? null,
      kind,
      city: opts.place?.city ?? null,
      state: opts.place?.state ?? null,
      zip: opts.place?.zip || null,
      // Null for the US, like every row from before 10IS went worldwide.
      country: opts.place?.country && opts.place.country !== "US" ? opts.place.country : null,
      meta: opts.meta ?? null,
      ...(opts.at ? { createdAt: opts.at } : {}),
    });
  } catch (err) {
    console.error(`[activity] failed to record ${kind}:`, err);
  }
}

/** Remember a player's home area unless they've typed one in themselves. */
export async function setHomeFromSearch(user: User | undefined, place: Place | null): Promise<void> {
  if (!user || !place || user.locationSource === "entered") return;
  if (user.homeZip === place.zip && user.homeCity === place.city) return;
  try {
    await db
      .update(users)
      .set({ homeCity: place.city, homeState: place.state, homeZip: place.zip, locationSource: "search", locationUpdatedAt: new Date() })
      .where(eq(users.id, user.id));
  } catch (err) {
    console.error("[activity] failed to set home area:", err);
  }
}

/** Bump last-seen at most every 10 minutes per user, for "active now" style metrics. */
const lastTouched = new Map<number, number>();
export function touchLastSeen(userId: number): void {
  const now = Date.now();
  if ((lastTouched.get(userId) ?? 0) > now - 10 * 60_000) return;
  lastTouched.set(userId, now);
  if (lastTouched.size > 20_000) lastTouched.clear();
  db.update(users)
    .set({ lastSeenAt: new Date(now) })
    .where(eq(users.id, userId))
    .catch((err: unknown) => console.error("[activity] last seen failed:", err));
}

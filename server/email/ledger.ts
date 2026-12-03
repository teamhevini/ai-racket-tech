import { and, desc, eq, gte, inArray, lt, or, sql } from "drizzle-orm";
import { db } from "../db";
import { emailSends } from "@shared/schema";
import type { OutgoingEmail, Sender } from "./send";
import { emailConfig } from "./config";

function idempotencyScope() {
  try {
    return new URL(emailConfig.appUrl).host;
  } catch {
    return "10is";
  }
}

/**
 * The never-double-send guarantee.
 *
 * Before sending, we claim the email's dedupe key with a unique insert. Only one
 * claimer can win, whether the other is the next timer tick, a cron call or a
 * second server. The same key goes to Resend as its idempotency key, so a crash
 * between "sent" and "recorded" can't send it twice either.
 */

export const MAX_ATTEMPTS = 3;

/** Can a later run still take this row over (a failed send, or one that died mid-send)? */
export function retryable(row: { status: string; attempts: number; updatedAt: Date }, now: Date) {
  if (row.attempts >= MAX_ATTEMPTS) return false;
  if (row.status === "failed") return true;
  return row.status === "sending" && row.updatedAt.getTime() < now.getTime() - STALE_MS;
}
/** A row stuck in "sending" this long means the server died mid-send; Resend's idempotency key makes a retry safe. */
const STALE_MS = 30 * 60_000;
/** Wait this long before retrying a failed send. */
const RETRY_AFTER_MS = 10 * 60_000;

export type Claim = { id: number } | null;

export async function claim(opts: { userId: number; kind: string; template: string; dedupeKey: string; now: Date }): Promise<Claim> {
  const [row] = await db
    .insert(emailSends)
    .values({
      userId: opts.userId,
      kind: opts.kind,
      template: opts.template,
      dedupeKey: opts.dedupeKey,
      status: "sending",
      attempts: 1,
      createdAt: opts.now,
      updatedAt: opts.now,
    })
    .onConflictDoNothing({ target: emailSends.dedupeKey })
    .returning({ id: emailSends.id });
  if (row) return row;
  // Already claimed. Take it over only if an earlier attempt failed or died, and only one taker wins.
  const [retry] = await db
    .update(emailSends)
    .set({ status: "sending", attempts: sql`${emailSends.attempts} + 1`, updatedAt: opts.now, error: null })
    .where(
      and(
        eq(emailSends.dedupeKey, opts.dedupeKey),
        lt(emailSends.attempts, MAX_ATTEMPTS),
        or(
          and(eq(emailSends.status, "failed"), lt(emailSends.updatedAt, new Date(opts.now.getTime() - RETRY_AFTER_MS))),
          and(eq(emailSends.status, "sending"), lt(emailSends.updatedAt, new Date(opts.now.getTime() - STALE_MS))),
        ),
      ),
    )
    .returning({ id: emailSends.id });
  return retry ?? null;
}

/** Record a decision not to send (e.g. they already did the thing the email asks for). */
export async function recordSkip(opts: { userId: number; kind: string; template: string; dedupeKey: string; now: Date; reason: string }) {
  await db
    .insert(emailSends)
    .values({
      userId: opts.userId,
      kind: opts.kind,
      template: opts.template,
      dedupeKey: opts.dedupeKey,
      status: "skipped",
      error: opts.reason,
      createdAt: opts.now,
      updatedAt: opts.now,
    })
    .onConflictDoNothing({ target: emailSends.dedupeKey });
}

/** Claim, send and record in one go. Returns "sent", "failed" or "taken" (someone else has it). */
export async function sendOnce(
  send: Sender,
  meta: { userId: number; kind: string; template: string; dedupeKey: string; now: Date },
  email: OutgoingEmail,
): Promise<"sent" | "failed" | "taken"> {
  const row = await claim(meta);
  if (!row) return "taken";
  try {
    // Prefixed with the site's host so a staging copy sharing the Resend account can't collide with production.
    const result = await send({ ...email, idempotencyKey: `${idempotencyScope()}/${meta.dedupeKey}` });
    await db
      .update(emailSends)
      .set({ status: "sent", sentAt: meta.now, updatedAt: meta.now, providerId: (result && result.id) || null })
      .where(eq(emailSends.id, row.id));
    return "sent";
  } catch (err) {
    await db
      .update(emailSends)
      .set({ status: "failed", updatedAt: meta.now, error: String((err as Error)?.message ?? err).slice(0, 500) })
      .where(eq(emailSends.id, row.id));
    console.error(`[email] ${meta.dedupeKey} failed:`, err);
    return "failed";
  }
}

/** Every ledger row for these users and kinds (sent, skipped, in flight or failed). */
export async function ledgerFor(userIds: number[], kinds: string[]) {
  if (!userIds.length) return [];
  return db
    .select()
    .from(emailSends)
    .where(and(inArray(emailSends.userId, userIds), inArray(emailSends.kind, kinds)))
    .orderBy(desc(emailSends.createdAt));
}

/** Users who got any marketing email (welcome series or weekly) since `since`. Keeps us to one a day. */
export async function recentlyMailed(userIds: number[], since: Date): Promise<Set<number>> {
  if (!userIds.length) return new Set();
  const rows = await db
    .select({ userId: emailSends.userId })
    .from(emailSends)
    .where(
      and(
        inArray(emailSends.userId, userIds),
        inArray(emailSends.kind, ["welcome", "weekly"]),
        inArray(emailSends.status, ["sent", "sending"]),
        gte(emailSends.updatedAt, since),
      ),
    );
  return new Set(rows.map((r) => r.userId));
}

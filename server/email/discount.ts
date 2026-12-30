import crypto from "crypto";
import { and, desc, eq, gte, inArray, isNotNull, isNull, or } from "drizzle-orm";
import { db } from "../db";
import { discountCodes, type DiscountCode } from "@shared/schema";
import { log } from "../log";
import { emailConfig } from "./config";

/**
 * hevini.com codes: the link between 10IS and Hevini's shop.
 *
 * Two kinds, each hanging off ONE discount in the hevini.com Shopify admin, so the store shows
 * two tidy discounts and its "Sales by discount" report traces every order to a 10IS member:
 *
 * - "welcome" (10IS-K7M4QX): every new sign-up, one use, for a first order.
 * - "member" (10IS-MEMBER-K7M4QX): Pro and Club members, every order, while they're members.
 *   Deleted from Shopify when the plan ends; a fresh one is made when they come back.
 *
 * 10IS adds each code to its discount through Shopify's Admin API and checks it's live before
 * showing or emailing it, so nobody is ever given a code that doesn't work at checkout.
 */

export type CodeKind = "welcome" | "member";

// No 0/O, 1/I/L: codes get read off phones and typed by hand.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newCode(kind: CodeKind = "welcome"): string {
  const bytes = crypto.randomBytes(6);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return kind === "member" ? `10IS-MEMBER-${out}` : `10IS-${out}`;
}

/** The person's one-time welcome code, created on first ask. Welcome codes are never revoked. */
export async function codeFor(userId: number, audience: "player" | "stringer", now = new Date()): Promise<DiscountCode> {
  const mine = async () =>
    (await db.select().from(discountCodes).where(and(eq(discountCodes.userId, userId), eq(discountCodes.kind, "welcome"))))[0];
  const existing = await mine();
  if (existing) return existing;
  for (let i = 0; i < 5; i++) {
    const [row] = await db
      .insert(discountCodes)
      .values({ userId, code: newCode("welcome"), kind: "welcome", audience, createdAt: now })
      .onConflictDoNothing()
      .returning();
    if (row) return row;
    // Either the code collided (try another) or a parallel run made this user's code (use it).
    const made = await mine();
    if (made) return made;
  }
  throw new Error("Couldn't create a unique discount code");
}

/** A link that applies the code at checkout, tagged so hevini.com analytics credit 10IS. */
export function shopLink(code: string, campaign: string, medium: "email" | "app" = "email") {
  const url = new URL(`${emailConfig.shopUrl}/discount/${encodeURIComponent(code)}`);
  url.searchParams.set("redirect", "/");
  url.searchParams.set("utm_source", "10is");
  url.searchParams.set("utm_medium", medium);
  url.searchParams.set("utm_campaign", campaign);
  return url.toString();
}

// ─── Shopify ────────────────────────────────────────────────────────────────

export interface CodeStore {
  /** Is this kind of code switched on in the store (its discount exists)? */
  has(kind: CodeKind): boolean;
  /** Ask the store to add codes to the kind's discount. Returns the store's job id; codes appear seconds later. */
  add(kind: CodeKind, codes: string[]): Promise<string | null>;
  /** Does this code work at checkout now, and what's the store's id for it (needed to delete it)? */
  check(kind: CodeKind, code: string, jobId: string | null): Promise<{ live: boolean; id: string | null }>;
  /** Delete codes (by the store's ids) so they stop working at checkout. */
  remove(kind: CodeKind, ids: string[]): Promise<void>;
}

const DISCOUNT_ENV: Record<CodeKind, string> = { welcome: "SHOPIFY_WELCOME_DISCOUNT_ID", member: "SHOPIFY_MEMBER_DISCOUNT_ID" };

function shopifyCredentials() {
  const e = process.env;
  return !!(e.SHOPIFY_STORE_DOMAIN?.trim() && (e.SHOPIFY_ADMIN_TOKEN?.trim() || (e.SHOPIFY_CLIENT_ID?.trim() && e.SHOPIFY_CLIENT_SECRET?.trim())));
}

/** Is this kind of code connected to hevini.com? With no kind: is either? */
export function shopifyConfigured(kind?: CodeKind) {
  if (!shopifyCredentials()) return false;
  const kinds: CodeKind[] = kind ? [kind] : ["welcome", "member"];
  return kinds.some((k) => !!process.env[DISCOUNT_ENV[k]]?.trim());
}

let cachedToken: { value: string; expires: number } | null = null;

async function shopifyToken(): Promise<string> {
  if (process.env.SHOPIFY_ADMIN_TOKEN?.trim()) return process.env.SHOPIFY_ADMIN_TOKEN.trim();
  if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.value;
  // Apps made in Shopify's Dev Dashboard swap their client ID and secret for a 24-hour token.
  const res = await fetch(`https://${shopDomain()}/admin/oauth/access_token`, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "client_credentials",
      client_id: process.env.SHOPIFY_CLIENT_ID!.trim(),
      client_secret: process.env.SHOPIFY_CLIENT_SECRET!.trim(),
    }),
  });
  if (!res.ok) throw new Error(`Shopify token ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { access_token: string; expires_in?: number };
  cachedToken = { value: body.access_token, expires: Date.now() + (body.expires_in ?? 86_399) * 1000 };
  return body.access_token;
}

function shopDomain() {
  return process.env.SHOPIFY_STORE_DOMAIN!.trim().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
}

function discountGid(kind: CodeKind) {
  const raw = process.env[DISCOUNT_ENV[kind]]!.trim();
  // Accept the number from the admin URL (…/discounts/123456) or a full gid.
  return raw.startsWith("gid://") ? raw : `gid://shopify/DiscountCodeNode/${raw.replace(/\D/g, "")}`;
}

async function shopifyGraphql<T>(query: string, variables: Record<string, unknown>): Promise<T> {
  const version = process.env.SHOPIFY_API_VERSION?.trim() || "2026-10";
  const res = await fetch(`https://${shopDomain()}/admin/api/${version}/graphql.json`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Shopify-Access-Token": await shopifyToken() },
    body: JSON.stringify({ query, variables }),
  });
  if (!res.ok) throw new Error(`Shopify ${res.status}: ${(await res.text()).slice(0, 200)}`);
  const body = (await res.json()) as { data?: T; errors?: Array<{ message: string }> };
  if (body.errors?.length) throw new Error(`Shopify: ${body.errors.map((e) => e.message).join("; ")}`);
  return body.data as T;
}

export const shopifyStore: CodeStore = {
  has(kind) {
    return shopifyConfigured(kind);
  },
  async add(kind, codes) {
    // Shopify takes up to 250 codes per call; callers never pass more.
    const data = await shopifyGraphql<{
      discountRedeemCodeBulkAdd: { bulkCreation: { id: string } | null; userErrors: Array<{ message: string }> };
    }>(
      `mutation AddCodes($discountId: ID!, $codes: [DiscountRedeemCodeInput!]!) {
        discountRedeemCodeBulkAdd(discountId: $discountId, codes: $codes) {
          bulkCreation { id }
          userErrors { field message }
        }
      }`,
      { discountId: discountGid(kind), codes: codes.slice(0, 250).map((code) => ({ code })) },
    );
    const errors = data.discountRedeemCodeBulkAdd.userErrors;
    if (errors.length) throw new Error(`Shopify: ${errors.map((e) => e.message).join("; ")}`);
    return data.discountRedeemCodeBulkAdd.bulkCreation?.id ?? null;
  },
  async check(kind, code, jobId) {
    const data = await shopifyGraphql<{ codeDiscountNodeByCode: { id: string } | null }>(
      `query Code($code: String!) { codeDiscountNodeByCode(code: $code) { id } }`,
      { code },
    );
    const live = !!data.codeDiscountNodeByCode && data.codeDiscountNodeByCode.id === discountGid(kind);
    if (!live) return { live, id: null };
    if (!jobId) return { live, id: await findCodeId(kind, code) };
    // The bulk-add job lists the id of each code it created; we keep it to delete the code later.
    const job = await shopifyGraphql<{
      discountRedeemCodeBulkCreation: { codes: { nodes: Array<{ code: string; discountRedeemCode: { id: string; code: string } | null }> } } | null;
    }>(
      `query Job($id: ID!) {
        discountRedeemCodeBulkCreation(id: $id) {
          codes(first: 250) { nodes { code discountRedeemCode { id code } } }
        }
      }`,
      { id: jobId },
    );
    const hit = job.discountRedeemCodeBulkCreation?.codes.nodes.find((n) => (n.discountRedeemCode?.code ?? n.code) === code);
    return { live, id: hit?.discountRedeemCode?.id ?? (await findCodeId(kind, code)) };
  },
  async remove(kind, ids) {
    if (!ids.length) return;
    const data = await shopifyGraphql<{ discountCodeRedeemCodeBulkDelete: { userErrors: Array<{ message: string }> } }>(
      `mutation RemoveCodes($discountId: ID!, $ids: [ID!]) {
        discountCodeRedeemCodeBulkDelete(discountId: $discountId, ids: $ids) {
          job { id }
          userErrors { field message }
        }
      }`,
      { discountId: discountGid(kind), ids },
    );
    const errors = data.discountCodeRedeemCodeBulkDelete.userErrors;
    if (errors.length) throw new Error(`Shopify: ${errors.map((e) => e.message).join("; ")}`);
  },
};

/** Look a code's id up directly (read-only; matched exactly, so a loose search can't pick the wrong code). */
async function findCodeId(kind: CodeKind, code: string): Promise<string | null> {
  try {
    // Checked against hevini.com's store on Admin API 2026-10 (discountNode; codeDiscountNode is deprecated).
    const data = await shopifyGraphql<{
      discountNode: { discount: { codes?: { nodes: Array<{ id: string; code: string }> } } } | null;
    }>(
      `query Find($id: ID!, $q: String!) {
        discountNode(id: $id) {
          discount { ... on DiscountCodeBasic { codes(first: 10, query: $q) { nodes { id code } } } }
        }
      }`,
      { id: discountGid(kind), q: `code:${code}` },
    );
    return data.discountNode?.discount.codes?.nodes.find((n) => n.code === code)?.id ?? null;
  } catch (err) {
    log(`couldn't look up ${code}: ${(err as Error).message}`, "email");
    return null;
  }
}

export function defaultStore(): CodeStore | null {
  return shopifyCredentials() ? shopifyStore : null;
}

// ─── Sync ───────────────────────────────────────────────────────────────────

const DAY = 86_400_000;

export interface SyncOpts {
  /** Shopify, or a stand-in in tests. null = no store. Defaults to Shopify when it's configured. */
  store?: CodeStore | null;
  now?: Date;
  /** Shopify adds and deletes codes in the background; how long to wait between checks. */
  waitMs?: number;
}

const wait = (ms: number | undefined) => (ms === 0 ? Promise.resolve() : new Promise((r) => setTimeout(r, ms ?? 1500)));

/**
 * Push pending codes to the store and mark the ones that are live; delete revoked member codes
 * and mark them gone once checkout refuses them. Failures are retried on the next run.
 */
export function syncCodes(opts: SyncOpts = {}) {
  // One sync at a time (the 5-minute tick, Stripe webhooks and the success page all call this):
  // two overlapping pushes of the same code would lose its Shopify id, and with it the ability to delete it.
  const run = syncQueue.then(() => syncCodesNow(opts));
  syncQueue = run.catch(() => undefined);
  return run;
}

let syncQueue: Promise<unknown> = Promise.resolve();

async function syncCodesNow(opts: SyncOpts) {
  const store = opts.store === undefined ? defaultStore() : opts.store;
  const now = opts.now ?? new Date();
  const result = { pushed: 0, live: 0, revoked: 0 };

  // A revoked code that never reached the store needs nothing from it.
  const neverSent = await db
    .update(discountCodes)
    .set({ status: "revoked", revokedAt: now, error: null })
    .where(and(eq(discountCodes.status, "revoking"), isNull(discountCodes.syncedAt)))
    .returning({ id: discountCodes.id });
  result.revoked += neverSent.length;
  if (!store) return result;

  for (const kind of ["member", "welcome"] as const) {
    if (!store.has(kind)) continue;
    const r = await syncKind(store, kind, now, opts.waitMs);
    result.pushed += r.pushed;
    result.live += r.live;
    result.revoked += r.revoked;
  }
  return result;
}

async function syncKind(store: CodeStore, kind: CodeKind, now: Date, waitMs: number | undefined) {
  const result = { pushed: 0, live: 0, revoked: 0 };
  const conds = [eq(discountCodes.kind, kind), inArray(discountCodes.status, ["pending", "failed"])];
  // Every waiting welcome code goes to the store, however long ago its owner signed up: someone
  // who joined from the "opening soon" page months before the shop opened is still owed theirs.
  // Codes whose account was deleted aren't needed. Newest first, 250 a run, so a backlog clears in a few runs.
  if (kind === "welcome") conds.push(isNotNull(discountCodes.userId));
  const pending = await db.select().from(discountCodes).where(and(...conds)).orderBy(desc(discountCodes.createdAt)).limit(250);

  // Codes we already asked for may simply be live by now; only push the ones that aren't.
  const toPush: DiscountCode[] = [];
  for (const row of pending) {
    if (row.syncedAt && (await markIfLive(store, row, now))) result.live++;
    else toPush.push(row);
  }
  if (toPush.length) {
    const ids = toPush.map((r) => r.id);
    const stillWanted = and(inArray(discountCodes.id, ids), inArray(discountCodes.status, ["pending", "failed"]));
    // Mark them as sent *before* asking Shopify, so a code revoked meanwhile is deleted there rather
    // than assumed never to have arrived.
    await db.update(discountCodes).set({ syncedAt: now }).where(stillWanted);
    try {
      const jobId = await store.add(kind, toPush.map((r) => r.code));
      // Keep the first job's id: a later re-push of the same code reports it as a duplicate, without an id.
      await db.update(discountCodes).set({ status: "pending", error: null }).where(stillWanted);
      if (jobId) {
        await db.update(discountCodes).set({ shopifyJobId: jobId }).where(and(stillWanted, isNull(discountCodes.shopifyJobId)));
        toPush.forEach((r) => (r.shopifyJobId ??= jobId));
      }
      result.pushed = toPush.length;
    } catch (err) {
      const message = String((err as Error).message ?? err).slice(0, 300);
      log(`${kind} code sync failed: ${message}`, "email");
      await db.update(discountCodes).set({ status: "failed", error: message }).where(stillWanted);
    }
    // Shopify adds codes in the background, usually within a second or two.
    for (let attempt = 0; attempt < 3 && toPush.some((r) => r.status !== "live"); attempt++) {
      await wait(waitMs);
      for (const row of toPush) {
        if (row.status !== "live" && (await markIfLive(store, row, now))) {
          row.status = "live";
          result.live++;
        }
      }
    }
  }

  result.revoked += await revokeKind(store, kind, now, waitMs);
  return result;
}

/** Delete revoked codes from the store and confirm checkout refuses them. */
async function revokeKind(store: CodeStore, kind: CodeKind, now: Date, waitMs: number | undefined) {
  const rows = await db
    .select()
    .from(discountCodes)
    .where(and(eq(discountCodes.kind, kind), eq(discountCodes.status, "revoking"), isNotNull(discountCodes.syncedAt)))
    .limit(250);
  if (!rows.length) return 0;
  // Find the store's id for codes whose id we haven't recorded yet (e.g. revoked while still being added).
  for (const row of rows.filter((r) => !r.shopifyId)) {
    const found = await safeCheck(store, kind, row);
    if (!found) continue;
    // Not live yet may only mean Shopify is still adding it; give a recent add time to land first.
    const settled = now.getTime() - (row.syncedAt?.getTime() ?? 0) > 10 * 60_000;
    if (!found.live && settled) {
      await markRevoked(row.id, now);
      row.status = "revoked";
    } else if (!found.live) {
      continue;
    } else if (found.id) {
      row.shopifyId = found.id;
      await db.update(discountCodes).set({ shopifyId: found.id }).where(eq(discountCodes.id, row.id));
    } else {
      await db
        .update(discountCodes)
        .set({ error: "Live in Shopify but its id is unknown. Delete it by hand: Discounts → 10IS members → Codes." })
        .where(eq(discountCodes.id, row.id));
    }
  }
  const toDelete = rows.filter((r) => r.status === "revoking" && r.shopifyId);
  if (toDelete.length) {
    try {
      await store.remove(kind, toDelete.map((r) => r.shopifyId!));
    } catch (err) {
      const message = String((err as Error).message ?? err).slice(0, 300);
      log(`${kind} code delete failed: ${message}`, "email");
      await db.update(discountCodes).set({ error: message }).where(inArray(discountCodes.id, toDelete.map((r) => r.id)));
      return rows.filter((r) => r.status === "revoked").length;
    }
    for (let attempt = 0; attempt < 3 && toDelete.some((r) => r.status === "revoking"); attempt++) {
      await wait(waitMs);
      for (const row of toDelete.filter((r) => r.status === "revoking")) {
        const found = await safeCheck(store, kind, row);
        if (found && !found.live) {
          await markRevoked(row.id, now);
          row.status = "revoked";
        }
      }
    }
  }
  return rows.filter((r) => r.status === "revoked").length;
}

async function safeCheck(store: CodeStore, kind: CodeKind, row: DiscountCode) {
  try {
    return await store.check(kind, row.code, row.shopifyJobId);
  } catch (err) {
    log(`discount code check failed: ${(err as Error).message}`, "email");
    return null;
  }
}

async function markIfLive(store: CodeStore, row: DiscountCode, now: Date) {
  const found = await safeCheck(store, row.kind as CodeKind, row);
  if (!found?.live) return false;
  // Only move pending/failed rows: a code revoked meanwhile must not come back to life here.
  await db
    .update(discountCodes)
    .set({ status: "live", error: null, syncedAt: now, liveAt: now, ...(found.id ? { shopifyId: found.id } : {}) })
    .where(and(eq(discountCodes.id, row.id), or(eq(discountCodes.status, "pending"), eq(discountCodes.status, "failed"))));
  return true;
}

async function markRevoked(id: number, now: Date) {
  await db.update(discountCodes).set({ status: "revoked", revokedAt: now, error: null }).where(eq(discountCodes.id, id));
}

import crypto from "crypto";
import { and, desc, eq, gte, inArray } from "drizzle-orm";
import { db } from "../db";
import { discountCodes, type DiscountCode } from "@shared/schema";
import { log } from "../log";
import { emailConfig } from "./config";

/**
 * hevini.com welcome codes.
 *
 * Each person gets their own code (10IS-K7M4QX). All codes hang off ONE discount in the
 * hevini.com Shopify admin ("10IS welcome"), so the store shows one discount, and its
 * "Sales by discount code" report traces every order to a 10IS member.
 *
 * 10IS adds each new code to that discount through Shopify's Admin API before the welcome
 * email goes out, so a code is never emailed before it works at checkout.
 */

// No 0/O, 1/I/L: codes get read off phones and typed by hand.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";

export function newCode(): string {
  const bytes = crypto.randomBytes(6);
  let out = "";
  for (const b of bytes) out += ALPHABET[b % ALPHABET.length];
  return `10IS-${out}`;
}

/** The person's code, created on first ask. */
export async function codeFor(userId: number, audience: "player" | "stringer", now = new Date()): Promise<DiscountCode> {
  const [existing] = await db.select().from(discountCodes).where(eq(discountCodes.userId, userId));
  if (existing) return existing;
  for (let i = 0; i < 5; i++) {
    const [row] = await db
      .insert(discountCodes)
      .values({ userId, code: newCode(), audience, createdAt: now })
      .onConflictDoNothing()
      .returning();
    if (row) return row;
    // Either the code collided (try another) or a parallel run made this user's code (use it).
    const [mine] = await db.select().from(discountCodes).where(eq(discountCodes.userId, userId));
    if (mine) return mine;
  }
  throw new Error("Couldn't create a unique discount code");
}

/** A link that applies the code at checkout, tagged so hevini.com analytics credit 10IS. */
export function shopLink(code: string, campaign: string) {
  const url = new URL(`${emailConfig.shopUrl}/discount/${encodeURIComponent(code)}`);
  url.searchParams.set("redirect", "/");
  url.searchParams.set("utm_source", "10is");
  url.searchParams.set("utm_medium", "email");
  url.searchParams.set("utm_campaign", campaign);
  return url.toString();
}

// ─── Shopify ────────────────────────────────────────────────────────────────

export interface CodeStore {
  /** Ask the store to add these codes to the welcome discount. May finish a few seconds later. */
  add(codes: string[]): Promise<void>;
  /** Is this code live at checkout? */
  isLive(code: string): Promise<boolean>;
}

export function shopifyConfigured() {
  const e = process.env;
  return !!(
    e.SHOPIFY_STORE_DOMAIN?.trim() &&
    e.SHOPIFY_WELCOME_DISCOUNT_ID?.trim() &&
    (e.SHOPIFY_ADMIN_TOKEN?.trim() || (e.SHOPIFY_CLIENT_ID?.trim() && e.SHOPIFY_CLIENT_SECRET?.trim()))
  );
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

function discountGid() {
  const raw = process.env.SHOPIFY_WELCOME_DISCOUNT_ID!.trim();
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
  async add(codes) {
    // Shopify takes up to 250 codes per call.
    for (let i = 0; i < codes.length; i += 250) {
      const data = await shopifyGraphql<{
        discountRedeemCodeBulkAdd: { userErrors: Array<{ message: string }> };
      }>(
        `mutation AddCodes($discountId: ID!, $codes: [DiscountRedeemCodeInput!]!) {
          discountRedeemCodeBulkAdd(discountId: $discountId, codes: $codes) {
            bulkCreation { id }
            userErrors { field message }
          }
        }`,
        { discountId: discountGid(), codes: codes.slice(i, i + 250).map((code) => ({ code })) },
      );
      const errors = data.discountRedeemCodeBulkAdd.userErrors;
      if (errors.length) throw new Error(`Shopify: ${errors.map((e) => e.message).join("; ")}`);
    }
  },
  async isLive(code) {
    const data = await shopifyGraphql<{ codeDiscountNodeByCode: { id: string } | null }>(
      `query Code($code: String!) { codeDiscountNodeByCode(code: $code) { id } }`,
      { code },
    );
    return !!data.codeDiscountNodeByCode && data.codeDiscountNodeByCode.id === discountGid();
  },
};

/**
 * Push pending codes to the store and mark the ones that are live.
 * Failed codes are retried on the next run (Shopify may have been down).
 */
export async function syncCodes(opts: { store?: CodeStore | null; now?: Date; waitMs?: number } = {}) {
  const store = opts.store === undefined ? (shopifyConfigured() ? shopifyStore : null) : opts.store;
  if (!store) return { pushed: 0, live: 0 };
  const now = opts.now ?? new Date();
  const pending = await db
    .select()
    .from(discountCodes)
    // Newest first, and only codes still inside the welcome series: older ones can't be emailed any more.
    .where(and(inArray(discountCodes.status, ["pending", "failed"]), gte(discountCodes.createdAt, new Date(now.getTime() - 16 * 86_400_000))))
    .orderBy(desc(discountCodes.createdAt))
    .limit(250);
  if (!pending.length) return { pushed: 0, live: 0 };
  // Codes we already asked for may simply be live by now; only push the ones that aren't.
  let live = 0;
  const toPush: DiscountCode[] = [];
  for (const row of pending) {
    if (row.syncedAt && (await safeIsLive(store, row.code))) {
      await markLive(row.id, now);
      live++;
    } else toPush.push(row);
  }
  if (!toPush.length) return { pushed: 0, live };
  try {
    await store.add(toPush.map((r) => r.code));
  } catch (err) {
    const message = String((err as Error).message ?? err).slice(0, 300);
    log(`discount code sync failed: ${message}`, "email");
    await db.update(discountCodes).set({ status: "failed", error: message, syncedAt: now }).where(inArray(discountCodes.id, toPush.map((r) => r.id)));
    return { pushed: 0, live };
  }
  await db.update(discountCodes).set({ status: "pending", error: null, syncedAt: now }).where(inArray(discountCodes.id, toPush.map((r) => r.id)));
  // Shopify adds codes in the background, usually within a second or two.
  for (let attempt = 0; attempt < 3; attempt++) {
    if (opts.waitMs !== 0) await new Promise((r) => setTimeout(r, opts.waitMs ?? 1500));
    for (const row of toPush) {
      if (row.status === "live") continue;
      if (await safeIsLive(store, row.code)) {
        await markLive(row.id, now);
        row.status = "live";
        live++;
      }
    }
    if (toPush.every((r) => r.status === "live")) break;
  }
  return { pushed: toPush.length, live };
}

async function safeIsLive(store: CodeStore, code: string) {
  try {
    return await store.isLive(code);
  } catch (err) {
    log(`discount code check failed: ${(err as Error).message}`, "email");
    return false;
  }
}

async function markLive(id: number, now: Date) {
  await db.update(discountCodes).set({ status: "live", error: null, syncedAt: now }).where(eq(discountCodes.id, id));
}

import { and, eq, inArray, isNotNull, isNull } from "drizzle-orm";
import { db } from "./db";
import { discountCodes, shops, users, type DiscountCode, type User } from "@shared/schema";
import { HEVINI_PERK, PAYMENT_PROBLEM, isMember, memberPerkActive, memberPerkUnlocksAt, type PerkView } from "@shared/perk";
import type Stripe from "stripe";
import { newCode, shopLink, shopifyConfigured, syncCodes, type CodeStore } from "./email/discount";
import { log } from "./log";

/**
 * Keeps every member's hevini.com member code in step with their 10IS plan:
 * - a member whose perk is active gets one code (and only one);
 * - when the plan ends (cancelled, unpaid, downgraded) the code is revoked and deleted in Shopify;
 * - coming back makes a fresh code, so an old leaked one never comes back to life;
 * - after a year a code is swapped for a new one, so its 12-use limit means 12 orders a year.
 *
 * Runs on every Stripe change, on the payment-success page, and every few minutes as a safety net.
 */

const DAY = 86_400_000;

export interface PerkOpts {
  now?: Date;
  /** Only these people (after a Stripe event). Default: everyone. */
  userIds?: number[];
}

/** Database only: decide which member codes should exist, create or revoke rows. No Shopify calls. */
export async function reconcileMemberCodes(opts: PerkOpts = {}) {
  const now = opts.now ?? new Date();
  const scope = opts.userIds;
  if (scope && !scope.length) return { created: 0, revoked: 0 };

  const people = await db.select().from(users).where(scope ? inArray(users.id, scope) : inArray(users.tier, ["pro", "club"]));
  const active = await db
    .select()
    .from(discountCodes)
    .where(
      and(
        eq(discountCodes.kind, "member"),
        inArray(discountCodes.status, ["pending", "live", "failed"]),
        // Everyone's active codes on a full run (to catch cancelled members); otherwise just the scope.
        scope ? inArray(discountCodes.userId, scope) : undefined,
      ),
    );
  const byUser = new Map<number | null, DiscountCode[]>();
  for (const c of active) byUser.set(c.userId, [...(byUser.get(c.userId) ?? []), c]);
  const userById = new Map(people.map((u) => [u.id, u]));
  if (!scope) {
    // Codes of people who aren't paid members any more (or deleted their account).
    const others = [...byUser.keys()].filter((id) => id === null || !userById.has(id)).filter((id): id is number => id !== null);
    if (others.length) for (const u of await db.select().from(users).where(inArray(users.id, others))) userById.set(u.id, u);
  }

  const toRevoke: number[] = [];
  let created = 0;
  for (const [userId, codes] of byUser) {
    const u = userId === null ? undefined : userById.get(userId);
    if (!u || !memberPerkActive(u, now)) toRevoke.push(...codes.map((c) => c.id));
    else {
      // A year-old code is replaced; its replacement is made below.
      const stale = codes.filter((c) => (c.liveAt ?? c.createdAt).getTime() < now.getTime() - HEVINI_PERK.member.codeLifeDays * DAY);
      toRevoke.push(...stale.map((c) => c.id));
    }
  }
  if (toRevoke.length) {
    await db.update(discountCodes).set({ status: "revoking" }).where(inArray(discountCodes.id, toRevoke));
  }
  const revoked = new Set(toRevoke);
  for (const u of people) {
    if (!memberPerkActive(u, now)) continue;
    if ((byUser.get(u.id) ?? []).some((c) => !revoked.has(c.id))) continue;
    if (await createMemberCode(u, now)) created++;
  }
  return { created, revoked: toRevoke.length };
}

async function createMemberCode(u: User, now: Date) {
  const [shop] = await db.select({ id: shops.id }).from(shops).where(eq(shops.ownerUserId, u.id)).limit(1);
  for (let i = 0; i < 5; i++) {
    // The partial unique index allows one active member code per person, so parallel runs can't make two.
    const [row] = await db
      .insert(discountCodes)
      .values({ userId: u.id, code: newCode("member"), kind: "member", audience: shop ? "stringer" : "player", createdAt: now })
      .onConflictDoNothing()
      .returning();
    if (row) return true;
    const [mine] = await db
      .select({ id: discountCodes.id })
      .from(discountCodes)
      .where(and(eq(discountCodes.userId, u.id), eq(discountCodes.kind, "member"), inArray(discountCodes.status, ["pending", "live", "failed"])));
    if (mine) return false;
  }
  throw new Error("Couldn't create a unique member code");
}

/**
 * Subscribers from before 10IS recorded billing details have no interval or start date, so their
 * perk waits (it can't tell a yearly member from last week's monthly one). Fill them in from Stripe.
 */
export async function backfillBilling(stripe: Pick<Stripe, "subscriptions"> | null, limit = 25) {
  if (!stripe) return 0;
  const missing = await db
    .select()
    .from(users)
    .where(and(inArray(users.tier, ["pro", "club"]), isNotNull(users.stripeSubscriptionId), isNull(users.planInterval)))
    .limit(limit);
  let filled = 0;
  for (const u of missing) {
    try {
      const sub = await stripe.subscriptions.retrieve(u.stripeSubscriptionId!);
      const interval = sub.items?.data?.[0]?.price?.recurring?.interval === "month" ? "month" : "year";
      const started = sub.start_date ? new Date(sub.start_date * 1000) : new Date();
      await db.update(users).set({ planInterval: interval, paidSince: started, planStatus: sub.status }).where(eq(users.id, u.id));
      filled++;
    } catch (err) {
      log(`couldn't read billing for user ${u.id}: ${(err as Error).message}`, "email");
    }
  }
  return filled;
}

/** Reconcile, then push new codes to Shopify and delete revoked ones. */
export async function syncMemberPerks(opts: PerkOpts & { store?: CodeStore | null; waitMs?: number; stripe?: Pick<Stripe, "subscriptions"> | null } = {}) {
  const now = opts.now ?? new Date();
  if (opts.stripe !== undefined) await backfillBilling(opts.stripe);
  const changes = await reconcileMemberCodes({ now, userIds: opts.userIds });
  const sync = await syncCodes({ store: opts.store, now, waitMs: opts.waitMs });
  return { ...changes, ...sync };
}

/** After a Stripe event: update this person now, without making Stripe wait on Shopify. */
export function syncPerkSoon(userId: number) {
  reconcileMemberCodes({ userIds: [userId] })
    .then(() => syncCodes())
    .catch((err) => log(`member perk sync failed for user ${userId}: ${(err as Error).message}`, "email"));
}

/** The member's code that works at checkout now, if any. */
export async function liveMemberCode(userId: number): Promise<DiscountCode | null> {
  const [row] = await db
    .select()
    .from(discountCodes)
    .where(and(eq(discountCodes.userId, userId), eq(discountCodes.kind, "member"), eq(discountCodes.status, "live")));
  return row ?? null;
}

/** Everything the app shows about someone's Hevini perk. */
export async function perkView(u: User, now = new Date(), opts: { store?: boolean } = {}): Promise<PerkView> {
  const storeOn = opts.store ?? shopifyConfigured("member");
  const codes = await db.select().from(discountCodes).where(eq(discountCodes.userId, u.id));
  const member = codes.find((c) => c.kind === "member" && ["pending", "live", "failed"].includes(c.status));
  const welcome = codes.find((c) => c.kind === "welcome" && c.status === "live");
  const view: PerkView = {
    state: "none",
    member: isMember(u),
    code: null,
    href: null,
    unlocksAt: null,
    ended: !isMember(u) && codes.some((c) => c.kind === "member"),
    welcome: welcome ? { code: welcome.code, href: shopLink(welcome.code, "10is-welcome", "app") } : null,
    amount: HEVINI_PERK.member.amount,
    minOrder: HEVINI_PERK.member.minOrder,
  };
  if (!view.member) return view;
  if (u.planStatus && PAYMENT_PROBLEM.includes(u.planStatus)) {
    view.state = "payment-issue";
  } else if (!memberPerkActive(u, now)) {
    view.state = "unlocks";
    view.unlocksAt = memberPerkUnlocksAt(u)?.toISOString() ?? null;
  } else if (member?.status === "live") {
    view.state = "live";
    view.code = member.code;
    view.href = shopLink(member.code, "10is-member", "app");
  } else if (!storeOn) view.state = "store-closed";
  else {
    // Usually live within a minute. A failing or long-pending code shouldn't keep promising that.
    const slow = !member || member.status === "failed" || now.getTime() - member.createdAt.getTime() > 10 * 60_000;
    view.state = slow && member ? "delayed" : "setting-up";
  }
  return view;
}

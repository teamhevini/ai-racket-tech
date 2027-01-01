import bcrypt from "bcryptjs";
import { and, eq, inArray, like, or, sql } from "drizzle-orm";
import { db } from "./db";
import {
  activityEvents,
  bookings,
  brands,
  emailEvents,
  planEvents,
  recommendationRuns,
  savedRackets,
  shops,
  stringerInvites,
  stringJobs,
  strings,
  users,
  type BookingStatus,
  type UserTier,
} from "@shared/schema";
import { DEMO_ACCOUNTS, DEMO_PASSWORD, DEMO_RACKET_BRAND, DEMO_RETAILER, DEMO_SHOPS } from "./b2b-seed-data";
import { lookupCity, zipsForCity } from "./geo";
import { listMrrCents } from "./plan-events";
import { resetDemoVisits, seedDemoVisits } from "./visits/demo";
import { log } from "./log";

/**
 * Preview only (SEED_DEMO=1): about eleven months of believable growth so every
 * command centre section has something to show. Every account is @example.com,
 * every business is fictional, and nothing here ever runs in production.
 *
 * Also creates admin@example.com (password = DEMO_PASSWORD) so the preview's
 * command centre can be opened without the real admin's credentials.
 */

export const DEMO_ADMIN_EMAIL = "admin@example.com";
const FAN_PREFIX = "fan";
const SHOP_PREFIX = "courtshop";
const FANS = 640;
const DAY = 86_400_000;

// City, state, relative weight of players, whether a demo shop is there.
const CITIES: Array<[string, string, number, boolean]> = [
  ["Portland", "OR", 9, true], ["Seattle", "WA", 8, true], ["San Francisco", "CA", 8, true], ["Los Angeles", "CA", 9, true],
  ["San Diego", "CA", 6, true], ["Austin", "TX", 8, true], ["Dallas", "TX", 6, true], ["Houston", "TX", 6, true],
  ["Denver", "CO", 6, true], ["Phoenix", "AZ", 5, true], ["Chicago", "IL", 7, true], ["Boston", "MA", 6, true],
  ["New York", "NY", 9, true], ["Brooklyn", "NY", 5, false], ["Miami", "FL", 7, true], ["Atlanta", "GA", 6, true],
  ["Charlotte", "NC", 4, true], ["Washington", "DC", 5, true], ["Philadelphia", "PA", 4, true], ["Minneapolis", "MN", 3, true],
  ["Scottsdale", "AZ", 4, false], ["Naples", "FL", 4, false], ["Tampa", "FL", 5, false], ["Orlando", "FL", 4, false],
  ["Nashville", "TN", 5, false], ["Raleigh", "NC", 4, false], ["Salt Lake City", "UT", 3, false], ["Boise", "ID", 2, false],
  ["Sacramento", "CA", 3, false], ["San Jose", "CA", 4, true], ["Las Vegas", "NV", 3, false], ["Kansas City", "MO", 2, false],
  ["Columbus", "OH", 2, false], ["Indianapolis", "IN", 2, false], ["Pittsburgh", "PA", 2, false], ["Richmond", "VA", 2, false],
  ["Charleston", "SC", 3, false], ["Savannah", "GA", 2, false], ["Honolulu", "HI", 2, false], ["Anchorage", "AK", 1, false],
];

const FIRST = ["Alex", "Sam", "Jordan", "Taylor", "Riley", "Casey", "Morgan", "Jamie", "Avery", "Quinn", "Noah", "Emma", "Liam", "Olivia", "Mia", "Lucas", "Ava", "Ethan", "Zoe", "Leo", "Isla", "Kai", "Nora", "Eli", "Maya", "Owen", "Ruby", "Theo", "Ivy", "Max"];
const LAST = ["Garcia", "Smith", "Nguyen", "Patel", "Kim", "Johnson", "Brown", "Lopez", "Chen", "Davis", "Martin", "Lee", "Walker", "Young", "Hall", "Allen", "King", "Wright", "Scott", "Green", "Baker", "Adams", "Nelson", "Hill", "Ramirez"];
const SHOP_WORDS = ["Baseline", "Topspin", "Deuce", "Ace", "Rally", "Center Court", "Sweet Spot", "Tiebreak", "Volley", "Crosscourt", "Love-All", "Match Point", "Drop Shot", "Slice", "Overhead", "Grand Slam", "Second Serve", "Hawk-Eye", "Let", "Approach", "Passing Shot", "Lob"];
const RACKETS = ["Babolat Pure Aero 98", "Wilson Blade 98 v9", "Head Speed MP", "Yonex EZONE 100", "Babolat Pure Drive", "Wilson Clash 100", "Head Radical MP", "Yonex VCORE 98", "Prince Phantom 100X", "Tecnifibre TF40"];

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

export async function resetDemoGrowth(): Promise<void> {
  // Their AI setups would otherwise survive as "anonymous" runs (user_id is set null on delete).
  await db.execute(sql`delete from recommendation_runs where user_id in (select id from users where email like ${`${FAN_PREFIX}%@example.com`} or email like ${`${SHOP_PREFIX}%@example.com`})`);
  // Cascades remove their rackets, jobs, activity and shops; bookings at demo shops go with the shops.
  await db.delete(users).where(or(like(users.email, `${FAN_PREFIX}%@example.com`), like(users.email, `${SHOP_PREFIX}%@example.com`), like(users.email, "brandco%@example.com")));
  await db.delete(brands).where(and(eq(brands.isDemo, true), like(brands.slug, "demo-co-%")));
  await db.delete(planEvents).where(eq(planEvents.source, "seed"));
  // Signed-out demo searches carry meta.demo so a reset never touches real ones.
  await db.delete(activityEvents).where(sql`${activityEvents.meta}->>'demo' = 'true'`);
  await db.delete(emailEvents).where(like(emailEvents.email, "%@example.com"));
  // Fan invites cascade with the fans; signed-out demo invites are found by their place id.
  await db.delete(stringerInvites).where(like(stringerInvites.placeId, "demo-invite-%"));
  await resetDemoVisits();
}

// First-touch campaign labels for preview players: [utm_source, utm_medium, utm_campaign, weight].
// Most players arrive with no UTM at all (direct / organic).
const SOURCES: Array<[string, string | null, string | null, number]> = [
  ["instagram", "social", "spring-launch", 10],
  ["instagram", "social", "string-check", 5],
  ["google", "cpc", "restring-near-me", 9],
  ["facebook", "social", "club-groups", 5],
  ["newsletter", "email", "weekly", 4],
  ["stringer-card", "qr", null, 6],
  ["reddit", "social", null, 3],
];
const NO_SOURCE_WEIGHT = 58;

export async function seedDemoGrowth(): Promise<void> {
  if (process.env.SEED_DEMO_RESET === "1") await resetDemoGrowth();
  const hash = await bcrypt.hash(DEMO_PASSWORD, 10);

  // Preview admin, so nobody has to type the real admin password into a preview.
  const [admin] = await db.select({ id: users.id }).from(users).where(eq(users.email, DEMO_ADMIN_EMAIL));
  if (!admin) await db.insert(users).values({ email: DEMO_ADMIN_EMAIL, firstName: "Preview", lastName: "Admin", isAdmin: true, tier: "club", passwordHash: hash });

  const [already] = await db.select({ id: users.id }).from(users).where(eq(users.email, `${FAN_PREFIX}0@example.com`));
  if (already) return;

  const rand = rng(20_26);
  const pick = <T,>(arr: readonly T[]) => arr[Math.floor(rand() * arr.length)];
  const now = Date.now();
  const START = now - 330 * DAY;
  const at = (t: number) => new Date(Math.min(t, now - 60_000));

  // Weighted city picker.
  const bag: number[] = [];
  CITIES.forEach(([, , w], i) => {
    for (let k = 0; k < w; k++) bag.push(i);
  });
  const zipCache = new Map<number, string[]>();
  const zipsFor = (i: number) => {
    if (!zipCache.has(i)) zipCache.set(i, zipsForCity(CITIES[i][0], CITIES[i][1]));
    return zipCache.get(i)!;
  };

  // ─── Backdate the original demo businesses so the timeline starts with them ──
  const founders = [...Object.values(DEMO_ACCOUNTS), ...DEMO_SHOPS.map((s) => s.email), DEMO_RETAILER.email, DEMO_RACKET_BRAND.email];
  const founderRows = await db.select({ id: users.id, email: users.email, tier: users.tier }).from(users).where(inArray(users.email, [...new Set(founders)]));
  for (const [i, f] of founderRows.entries()) {
    const created = at(START + i * 6 * DAY);
    await db.update(users).set({ createdAt: created, homeCity: "Portland", homeState: "OR", homeZip: "97214", locationSource: "entered" }).where(eq(users.id, f.id));
    if (f.tier !== "free") await db.insert(planEvents).values({ subjectType: "user", subjectId: f.id, userId: f.id, fromPlan: "free", toPlan: f.tier, interval: "year", mrrCents: listMrrCents("user", f.tier, "year"), source: "seed", createdAt: at(created.getTime() + 3 * DAY) });
  }
  const oldShops = await db.select().from(shops).where(eq(shops.isDemo, true));
  for (const s of oldShops) {
    const owner = founderRows.find((f) => f.id === s.ownerUserId);
    const created = owner ? at(START + 10 * DAY) : at(START);
    await db.update(shops).set({ state: "OR", zip: "97214", createdAt: created }).where(eq(shops.id, s.id));
    if (s.plan === "pro") await db.insert(planEvents).values({ subjectType: "shop", subjectId: s.id, userId: s.ownerUserId, fromPlan: "free", toPlan: "pro", interval: "month", mrrCents: listMrrCents("shop", "pro"), source: "seed", createdAt: at(created.getTime() + 20 * DAY) });
  }
  const oldBrands = await db.select().from(brands).where(eq(brands.isDemo, true));
  for (const [i, b] of oldBrands.entries()) {
    const created = at(START + (40 + i * 35) * DAY);
    await db.update(brands).set({ createdAt: created }).where(eq(brands.id, b.id));
    if (b.ownerUserId) await db.update(users).set({ createdAt: created }).where(eq(users.id, b.ownerUserId));
    if (b.plan !== "free") await db.insert(planEvents).values({ subjectType: "brand", subjectId: b.id, userId: b.ownerUserId, fromPlan: "free", toPlan: b.plan, interval: "month", mrrCents: listMrrCents("brand", b.plan), source: "seed", createdAt: at(created.getTime() + 14 * DAY) });
  }

  // ─── Shops across the country ──────────────────────────────────────────────
  const shopCities = CITIES.map((c, i) => ({ c, i })).filter(({ c }) => c[3]);
  const shopByCity = new Map<number, Array<{ id: number; labourCents: number; turnaroundHours: number; name: string }>>();
  if (oldShops.length) shopByCity.set(0, oldShops.map((s) => ({ id: s.id, labourCents: s.labourCents, turnaroundHours: s.turnaroundHours, name: s.name })));
  let shopN = 0;
  for (const { c, i } of shopCities) {
    const count = i === 0 ? 0 : c[2] >= 8 ? 2 : 1;
    for (let k = 0; k < count; k++, shopN++) {
      // Shops arrive steadily, the big cities first.
      const created = at(START + (30 + shopN * 11 + Math.floor(rand() * 10)) * DAY);
      const zip = pick(zipsFor(i).length ? zipsFor(i) : ["00000"]);
      const name = `${SHOP_WORDS[shopN % SHOP_WORDS.length]} ${pick(["Strings", "Stringing", "Racquet Lab", "Pro Shop", "Tennis Co."])}`;
      const [owner] = await db
        .insert(users)
        .values({ email: `${SHOP_PREFIX}${shopN}@example.com`, firstName: pick(FIRST), lastName: pick(LAST), passwordHash: hash, createdAt: created, homeCity: c[0], homeState: c[1], homeZip: zip, locationSource: "entered", lastSeenAt: at(now - Math.floor(rand() * 5) * DAY) })
        .returning();
      const plan = rand() < 0.42 ? "pro" : "free";
      const [shop] = await db
        .insert(shops)
        .values({
          ownerUserId: owner.id,
          slug: `demo-${SHOP_PREFIX}-${shopN}`,
          name,
          tagline: "Demo shop for the preview.",
          city: c[0],
          state: c[1],
          zip,
          labourCents: 1800 + Math.floor(rand() * 12) * 100,
          turnaroundHours: pick([24, 24, 48, 72]),
          plan,
          isDemo: true,
          createdAt: created,
        })
        .returning();
      if (plan === "pro") {
        const up = at(created.getTime() + (7 + Math.floor(rand() * 40)) * DAY);
        await db.insert(planEvents).values({ subjectType: "shop", subjectId: shop.id, userId: owner.id, fromPlan: "free", toPlan: "pro", interval: "month", mrrCents: listMrrCents("shop", "pro"), source: "seed", createdAt: up });
      } else if (rand() < 0.3) {
        // Tried Pro and went back: a cancellation in the movements chart.
        const up = at(created.getTime() + 10 * DAY);
        await db.insert(planEvents).values({ subjectType: "shop", subjectId: shop.id, userId: owner.id, fromPlan: "free", toPlan: "pro", interval: "month", mrrCents: listMrrCents("shop", "pro"), source: "seed", createdAt: up });
        await db.insert(planEvents).values({ subjectType: "shop", subjectId: shop.id, userId: owner.id, fromPlan: "pro", toPlan: "free", interval: null, mrrCents: 0, source: "seed", createdAt: at(up.getTime() + (35 + Math.floor(rand() * 60)) * DAY) });
      }
      const list = shopByCity.get(i) ?? [];
      list.push({ id: shop.id, labourCents: shop.labourCents, turnaroundHours: shop.turnaroundHours, name });
      shopByCity.set(i, list);
    }
  }

  // Two more fictional brands that signed up mid-year.
  for (const [k, def] of [
    { name: "Vantage Strings", kind: "string" as const, plan: "insights" as const, day: 150 },
    { name: "Rally Outfitters", kind: "retailer" as const, plan: "free" as const, day: 220 },
  ].entries()) {
    const created = at(START + def.day * DAY);
    const [owner] = await db.insert(users).values({ email: `brandco${k}@example.com`, firstName: pick(FIRST), lastName: pick(LAST), passwordHash: hash, createdAt: created }).returning();
    const [b] = await db.insert(brands).values({ name: def.name, slug: `demo-co-${k}`, kind: def.kind, plan: def.plan, claimed: true, ownerUserId: owner.id, isDemo: true, tagline: "Demo company for the preview.", createdAt: created }).returning();
    if (def.plan !== "free") await db.insert(planEvents).values({ subjectType: "brand", subjectId: b.id, userId: owner.id, fromPlan: "free", toPlan: def.plan, interval: "month", mrrCents: listMrrCents("brand", def.plan), source: "seed", createdAt: at(created.getTime() + 21 * DAY) });
  }

  // ─── Players ───────────────────────────────────────────────────────────────
  const anyStrings = await db.select({ id: strings.id, brandName: strings.brandName, model: strings.model, setPriceCents: strings.setPriceCents }).from(strings).limit(40);
  const userRows: Array<typeof users.$inferInsert> = [];
  const plans: Array<{ idx: number; tier: UserTier; interval: "month" | "year"; upAt: number; cancelAt: number | null }> = [];
  for (let p = 0; p < FANS; p++) {
    // Accelerating signups: most of the curve is in the last few months, with a launch-week spike.
    const u = rand();
    let t = START + Math.pow(u, 0.55) * (now - START);
    if (p > FANS - 70) t = now - rand() * 7 * DAY;
    const ci = pick(bag);
    const [city, state] = CITIES[ci];
    const zips = zipsFor(ci);
    const located = rand();
    const source = located < 0.68 ? "entered" : located < 0.93 ? "search" : null;
    const tierRoll = rand();
    const tier: UserTier = tierRoll < 0.035 ? "club" : tierRoll < 0.13 ? "pro" : "free";
    let finalTier: UserTier = tier;
    if (tier !== "free") {
      const upAt = Math.min(now - 3_600_000, t + (1 + Math.floor(rand() * 30)) * DAY);
      const cancels = rand() < 0.22 && upAt < now - 40 * DAY;
      const cancelAt = cancels ? Math.min(now - DAY, upAt + (30 + Math.floor(rand() * 120)) * DAY) : null;
      if (cancelAt) finalTier = "free";
      plans.push({ idx: p, tier, interval: rand() < 0.55 ? "year" : "month", upAt, cancelAt });
    }
    // Only unsubscribe people whose opt-out date has already happened (no pile-up at "now").
    const unsubDelay = (5 + Math.floor(rand() * 60)) * DAY;
    const unsub = rand() < 0.05 && t + unsubDelay < now - DAY;
    userRows.push({
      email: `${FAN_PREFIX}${p}@example.com`,
      firstName: pick(FIRST),
      lastName: pick(LAST),
      passwordHash: hash,
      tier: finalTier,
      reminderEnabled: !unsub && rand() < 0.72,
      emailMarketing: !unsub && rand() < 0.58,
      unsubscribedAt: unsub ? at(t + unsubDelay) : null,
      homeCity: source ? city : null,
      homeState: source ? state : null,
      homeZip: source && zips.length ? pick(zips) : null,
      locationSource: source,
      locationUpdatedAt: source ? at(t) : null,
      createdAt: at(t),
    });
  }
  // Signup sources from their own random stream, so the rest of the demo data stays identical.
  const srcRand = rng(80);
  const srcTotal = NO_SOURCE_WEIGHT + SOURCES.reduce((a, x) => a + x[3], 0);
  for (const row of userRows) {
    let r = srcRand() * srcTotal - NO_SOURCE_WEIGHT;
    if (r < 0) continue;
    const hit = SOURCES.find((x) => (r -= x[3]) < 0) ?? SOURCES[0];
    row.signupSource = hit[0];
    row.signupMedium = hit[1];
    row.signupCampaign = hit[2];
  }
  const inserted: Array<{ id: number; createdAt: Date | null; homeCity: string | null; email: string; unsubscribedAt: Date | null; reminderEnabled: boolean }> = [];
  for (let i = 0; i < userRows.length; i += 200) {
    inserted.push(
      ...(await db
        .insert(users)
        .values(userRows.slice(i, i + 200))
        .returning({ id: users.id, createdAt: users.createdAt, homeCity: users.homeCity, email: users.email, unsubscribedAt: users.unsubscribedAt, reminderEnabled: users.reminderEnabled })),
    );
  }

  const planRows: Array<typeof planEvents.$inferInsert> = [];
  for (const pl of plans) {
    const u = inserted[pl.idx];
    planRows.push({ subjectType: "user", subjectId: u.id, userId: u.id, fromPlan: "free", toPlan: pl.tier, interval: pl.interval, mrrCents: listMrrCents("user", pl.tier, pl.interval), source: "seed", createdAt: at(pl.upAt) });
    if (pl.tier === "pro" && !pl.cancelAt && rand() < 0.18) {
      // Upgrade Pro → Club: expansion MRR.
      const later = Math.min(now - DAY, pl.upAt + (20 + Math.floor(rand() * 80)) * DAY);
      if (later > pl.upAt + DAY) {
        planRows.push({ subjectType: "user", subjectId: u.id, userId: u.id, fromPlan: "pro", toPlan: "club", interval: pl.interval, mrrCents: listMrrCents("user", "club", pl.interval), source: "seed", createdAt: at(later) });
        await db.update(users).set({ tier: "club" }).where(eq(users.id, u.id));
      }
    }
    if (pl.cancelAt) planRows.push({ subjectType: "user", subjectId: u.id, userId: u.id, fromPlan: pl.tier, toPlan: "free", interval: null, mrrCents: 0, source: "seed", createdAt: at(pl.cancelAt) });
  }
  for (let i = 0; i < planRows.length; i += 300) await db.insert(planEvents).values(planRows.slice(i, i + 300));

  // ─── What players do ───────────────────────────────────────────────────────
  const activity: Array<typeof activityEvents.$inferInsert> = [];
  const runs: Array<typeof recommendationRuns.$inferInsert> = [];
  const rackets: Array<typeof savedRackets.$inferInsert & { _p: number }> = [];
  const mails: Array<typeof emailEvents.$inferInsert> = [];
  const bookingPlan: Array<{ p: number; when: number }> = [];
  const lastSeen = new Map<number, number>();
  const runOutput = { setup: { mains: { stringFamily: "Polyester", exampleStrings: ["Solinco Hyper-G 17"], gauge: "17", tension: "50" } }, alternatives: [], explanation: "", warnings: [], confidenceReason: "" };

  inserted.forEach((u, p) => {
    const joined = new Date(u.createdAt ?? now).getTime();
    const ci = CITIES.findIndex((c) => c[0] === (u.homeCity ?? userRows[p].homeCity)) ;
    const cityIdx = ci >= 0 ? ci : pick(bag);
    const [city, state] = CITIES[cityIdx];
    const zip = userRows[p].homeZip ?? null;
    const place = { city, state, zip };
    activity.push({ userId: u.id, kind: "signup", createdAt: at(joined) });
    // First session: a setup, usually a stringer search, often a racket.
    runs.push({ userId: u.id, inputsJson: { racketId: null, level: pick(["beginner", "intermediate", "advanced"]) }, outputJson: runOutput, confidence: pick(["high", "medium", "medium", "estimated"]), createdAt: at(joined + 600_000) });
    if (rand() < 0.7) activity.push({ userId: u.id, kind: "stringer_search", ...place, meta: { results: 3 + Math.floor(rand() * 10) }, createdAt: at(joined + 900_000) });
    if (rand() < 0.78) rackets.push({ _p: p, userId: u.id, nickname: "Match racket", brand: pick(RACKETS).split(" ")[0], model: pick(RACKETS), hoursPerWeek: 2 + Math.floor(rand() * 6), reminderEnabled: u.reminderEnabled, createdAt: at(joined + 1_200_000) });
    if (rand() < 0.22) rackets.push({ _p: p, userId: u.id, nickname: "Backup", brand: pick(RACKETS).split(" ")[0], model: pick(RACKETS), hoursPerWeek: 3, reminderEnabled: u.reminderEnabled, createdAt: at(joined + 5 * DAY) });
    let last = joined;
    // Monthly retention: strong first month, decaying to a loyal core.
    const loyalty = 0.45 + rand() * 0.5;
    for (let m = 1; joined + m * 30 * DAY < now; m++) {
      const pActive = (0.5 * Math.pow(0.8, m - 1) + 0.18) * loyalty * 1.4;
      if (rand() > pActive) continue;
      const sessions = 1 + Math.floor(rand() * 4);
      for (let k = 0; k < sessions; k++) {
        const t = joined + (m * 30 + Math.floor(rand() * 30)) * DAY;
        if (t >= now) break;
        last = Math.max(last, t);
        activity.push({ userId: u.id, kind: "login", createdAt: at(t) });
        if (rand() < 0.35) runs.push({ userId: u.id, inputsJson: { racketId: null }, outputJson: runOutput, confidence: pick(["high", "medium"]), createdAt: at(t + 300_000) });
        if (rand() < 0.25) activity.push({ userId: u.id, kind: "stringer_search", ...place, meta: { results: 4 }, createdAt: at(t + 400_000) });
        if (rand() < 0.3 && shopByCity.has(cityIdx)) bookingPlan.push({ p, when: t + 600_000 });
      }
      // A restring reminder email roughly every couple of months for reminder users.
      if (u.reminderEnabled && !u.unsubscribedAt && m % 2 === 0) mails.push({ email: u.email, userId: u.id, kind: "sent", category: "reminders", source: "reminder-job", createdAt: at(joined + m * 30 * DAY) });
    }
    if (shopByCity.has(cityIdx) && rand() < 0.3) bookingPlan.push({ p, when: joined + DAY });
    // Launch week: everyone who joined recently is active now.
    if (joined > now - 7 * DAY) last = Math.max(last, now - Math.floor(rand() * 2 * DAY));
    lastSeen.set(u.id, last);
    if (u.unsubscribedAt) {
      mails.push({ email: u.email, userId: u.id, kind: "unsubscribe", category: "all", source: pick(["link", "link", "one-click"]), createdAt: u.unsubscribedAt });
      activity.push({ userId: u.id, kind: "unsubscribe", createdAt: u.unsubscribedAt });
    } else if (userRows[p].emailMarketing === false && rand() < 0.08) {
      const when = at(joined + (10 + Math.floor(rand() * 90)) * DAY);
      mails.push({ email: u.email, userId: u.id, kind: "unsubscribe", category: "marketing", source: "account", createdAt: when });
    }
  });

  // Signed-out searches, heavy in cities with no shop yet (the "players but no shop" story).
  for (let k = 0; k < 520; k++) {
    const ci = rand() < 0.45 ? pick(CITIES.map((_, i) => i).filter((i) => !CITIES[i][3])) : pick(bag);
    const [city, state] = CITIES[ci];
    const zs = zipsFor(ci);
    activity.push({ userId: null, kind: "stringer_search", city, state, zip: zs.length ? pick(zs) : null, meta: { results: 0, demo: true }, createdAt: at(START + Math.pow(rand(), 0.5) * (now - START)) });
  }
  // Outreach-list unsubscribes from people without accounts (the founder's mass emails).
  for (let k = 0; k < 14; k++) mails.push({ email: `outreach${k}@example.com`, userId: null, kind: "unsubscribe", category: "marketing", source: "link", createdAt: at(now - Math.floor(rand() * 25) * DAY) });

  for (let i = 0; i < activity.length; i += 500) await db.insert(activityEvents).values(activity.slice(i, i + 500));
  for (let i = 0; i < runs.length; i += 300) await db.insert(recommendationRuns).values(runs.slice(i, i + 300));
  for (let i = 0; i < mails.length; i += 500) await db.insert(emailEvents).values(mails.slice(i, i + 500));
  const racketIds: Array<{ id: number; userId: number }> = [];
  for (let i = 0; i < rackets.length; i += 300) {
    racketIds.push(...(await db.insert(savedRackets).values(rackets.slice(i, i + 300).map(({ _p, ...r }) => r)).returning({ id: savedRackets.id, userId: savedRackets.userId })));
  }
  const racketOf = new Map(racketIds.map((r) => [r.userId, r.id]));

  // ─── Bookings at local shops ───────────────────────────────────────────────
  const bookingRows: Array<typeof bookings.$inferInsert> = [];
  const jobRows: Array<typeof stringJobs.$inferInsert> = [];
  for (const b of bookingPlan) {
    const u = inserted[b.p];
    const ci = CITIES.findIndex((c) => c[0] === (userRows[b.p].homeCity ?? ""));
    const local = shopByCity.get(ci);
    if (!local) continue;
    const shop = pick(local);
    const when = at(b.when);
    const age = now - when.getTime();
    const s = pick(anyStrings);
    const status: BookingStatus =
      age < 2 * DAY ? pick(["requested", "accepted", "in_progress", "ready"] as const) : rand() < 0.06 ? "cancelled" : rand() < 0.04 ? "declined" : "collected";
    const racketId = racketOf.get(u.id) ?? null;
    bookingRows.push({
      shopId: shop.id,
      playerUserId: u.id,
      savedRacketId: racketId,
      customerName: `${userRows[b.p].firstName} ${userRows[b.p].lastName}`,
      customerEmail: u.email,
      racketLabel: pick(RACKETS),
      stringId: s?.id ?? null,
      mains: s ? `${s.brandName} ${s.model}` : null,
      tensionMains: 48 + Math.floor(rand() * 8),
      dropOffAt: when,
      dueAt: new Date(when.getTime() + shop.turnaroundHours * 3_600_000),
      status,
      statusLog: [{ status: "requested", at: when.toISOString() }, ...(status !== "requested" ? [{ status, at: new Date(when.getTime() + 20 * 3_600_000).toISOString() }] : [])],
      priceCents: shop.labourCents + (s?.setPriceCents ?? 1500),
      source: pick(["app", "app", "app", "reminder", "profile"]),
      createdAt: when,
      updatedAt: when,
    });
    if (status === "collected" && racketId) jobRows.push({ userId: u.id, savedRacketId: racketId, strungAt: new Date(when.getTime() + 20 * 3_600_000), mains: s ? `${s.brandName} ${s.model}` : null, price: (shop.labourCents + (s?.setPriceCents ?? 1500)) / 100, notes: `Strung by ${shop.name}`, createdAt: new Date(when.getTime() + 20 * 3_600_000) });
  }
  // Walk-ins the shops log themselves.
  for (const [, list] of shopByCity) {
    for (const shop of list) {
      for (let k = 0; k < 6 + Math.floor(rand() * 18); k++) {
        const when = at(now - Math.floor(rand() * 200) * DAY);
        bookingRows.push({ shopId: shop.id, customerName: `${pick(FIRST)} ${pick(LAST)}`, racketLabel: pick(RACKETS), dropOffAt: when, dueAt: new Date(when.getTime() + DAY), status: "collected", statusLog: [], priceCents: shop.labourCents + 1500, source: "walk-in", shareHistory: false, createdAt: when, updatedAt: when });
      }
    }
  }
  for (let i = 0; i < bookingRows.length; i += 300) await db.insert(bookings).values(bookingRows.slice(i, i + 300));
  for (let i = 0; i < jobRows.length; i += 300) await db.insert(stringJobs).values(jobRows.slice(i, i + 300));

  for (const [id, t] of lastSeen) await db.update(users).set({ lastSeenAt: at(t) }).where(eq(users.id, id));

  // ─── Stringers players invited (in cities with no 10IS shop yet) ─────────────
  const invRand = rng(81);
  const noShop = CITIES.filter((c) => !c[3]);
  const inviteRows: Array<typeof stringerInvites.$inferInsert> = [];
  let code = 0;
  for (const [k, [city, state]] of noShop.slice(0, 12).entries()) {
    const zip = zipsForCity(city, state)[0] ?? "";
    const name = `${SHOP_WORDS[(k * 7) % SHOP_WORDS.length]} Racquet ${k % 2 ? "Shop" : "Studio"}`;
    const placeId = `demo-invite-${k}`;
    const address = `${100 + k * 37} ${["Main", "Oak", "Court", "Market"][k % 4]} St, ${city}, ${state} ${zip}`.trim();
    // A few hot leads, a long tail of single invites.
    const n = k < 3 ? 6 - k + Math.floor(invRand() * 4) : 1 + Math.floor(invRand() * 3);
    const accepted = k === 4;
    const inviters = new Set<number>();
    for (let j = 0; j < n; j++) {
      const signedOut = invRand() < 0.2;
      let inviter: number | null = null;
      if (!signedOut) {
        const u = inserted[Math.floor(invRand() * inserted.length)];
        if (inviters.has(u.id)) continue;
        inviters.add(u.id);
        inviter = u.id;
      }
      inviteRows.push({
        code: `demoinv${code++}`,
        inviterUserId: inviter,
        placeId,
        placeName: name,
        placeAddress: address,
        opens: Math.floor(invRand() * 3),
        acceptedAt: accepted ? at(now - 10 * DAY) : null,
        createdAt: at(now - Math.floor(invRand() * 120) * DAY),
      });
    }
  }
  if (inviteRows.length) await db.insert(stringerInvites).values(inviteRows);

  await seedDemoVisits(now);

  // Keep lookupCity warm for the markets map (no-op if already cached).
  for (const [c, s] of CITIES.slice(0, 5)) lookupCity(c, s);
  log(`command center demo: ${inserted.length} players, ${shopN} shops, ${bookingRows.length} bookings, ${activity.length} activity rows`, "seed");
}

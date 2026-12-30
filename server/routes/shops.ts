import { Router, type Request } from "express";
import { and, desc, eq, inArray, ne, notInArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import {
  affiliateClicks,
  bookingInputSchema,
  bookings,
  sampleProgramShops,
  samplePrograms,
  savedRackets,
  savedStringers,
  shopInputSchema,
  shops,
  stringerInvites,
  stringJobs,
  strings,
  brands,
  walkInInputSchema,
  type Booking,
  type BookingStatus,
  type Shop,
  users,
} from "@shared/schema";
import { FREE_SHOP_MONTHLY_BOOKINGS, SAMPLE_PLATFORM_FEE_PCT, SHOP_PLANS } from "@shared/tiers";
import { reminderState } from "@shared/reminders";
import { asyncHandler, currentUser, loadUser, rateLimit, requireAuth } from "../auth";
import {
  NEXT_STATUS,
  bookingsThisMonth,
  matchCatalog,
  dueFrom,
  httpError,
  notifyPlayer,
  priceFor,
  recordSignals,
  shopForOwner,
  uniqueSlug,
  usersByIds,
  writeJobToBag,
} from "../b2b";
import { applyBusinessCheckout, getStripe } from "./billing";
import { newCode } from "./marketplace";
import { parseBody, parseId } from "./util";
import { normaliseState, resolvePlace, resolvePlaceIn } from "../geo";
import { parseAddress } from "@shared/address";
import { SHOP_CURRENCIES, countryName, countryOf, currencyFor, isUS, normalisePostal, postalFor } from "@shared/countries";
import { geocodeWithPlaces } from "../places";
import { localeOf, t as tr } from "../i18n";
import { checkoutOptions } from "../checkout-options";
import { distanceMiles, sameName, shopPoint } from "../nearby";
import { mailer } from "../email";
import { emailConfig, scopedKey } from "../email/config";
import { stringerJoined } from "../email/templates";

/**
 * Fill a shop's state (and city, if blank) from its ZIP, or its state from the city,
 * using the offline place lookup. Only touches fields that are part of this write.
 */
function withShopPlace<T extends { city?: string | null; state?: string | null; zip?: string | null }>(data: T, current?: Pick<Shop, "city" | "state" | "zip">): T {
  const out = { ...data };
  if (out.state !== undefined) out.state = normaliseState(out.state);
  const city = out.city !== undefined ? out.city : current?.city ?? null;
  if (out.zip) {
    const p = resolvePlace(out.zip);
    if (p) {
      out.state = p.state;
      if (!city) out.city = p.city;
    }
  } else if (out.city && !out.state && !(out.zip === undefined && current?.zip)) {
    const st = current?.state ?? null;
    const p = resolvePlace(st ? `${out.city}, ${st}` : out.city) ?? (st ? resolvePlace(out.city) : null);
    if (p) out.state = p.state;
  }
  return out;
}

type PlaceFields = { city?: string | null; state?: string | null; zip?: string | null; country?: string; currency?: string };
type ShopPlaceResult<T> = { ok: true; data: T & { lat?: number | null; lng?: number | null } } | { ok: false; field: string; message: string };

/**
 * Work out where a shop is from what it typed, in its own country.
 *
 * The US goes through withShopPlace exactly as before 10IS went worldwide. Outside
 * the US the postcode is checked against the country's format, the town must be
 * one we can find (offline town list, or Google for a postcode when a key is set),
 * and the point is stored on the shop, since there's no offline postcode data to
 * look it up from later. Nothing here ever falls back to another country's data.
 */
async function placeShop<T extends PlaceFields>(req: Request, data: T, current?: Shop): Promise<ShopPlaceResult<T>> {
  const locale = localeOf(req);
  const country = countryOf(data.country ?? current?.country);
  const touchesPlace = data.country !== undefined || data.city !== undefined || data.zip !== undefined || data.state !== undefined;
  if (data.currency && !(SHOP_CURRENCIES as readonly string[]).includes(data.currency)) {
    return { ok: false, field: "currency", message: "Pick a currency from the list." };
  }
  if (isUS(country)) {
    if (data.zip && !/^\d{5}$/.test(data.zip)) return { ok: false, field: "zip", message: tr(locale, "zipFormat") };
    const out = withShopPlace(data, current);
    // Moving back to the US from abroad: the ZIP places the shop again, so drop the stored point.
    return { ok: true, data: current && !isUS(current.country) && touchesPlace ? { ...out, lat: null, lng: null } : out };
  }
  const out: T & { lat?: number | null; lng?: number | null } = { ...data, country, state: null };
  // A new shop, or one that changed country, prices in that country's money unless it picked another.
  if (!data.currency && (!current || countryOf(current.country) !== country)) out.currency = currencyFor(country);
  if (!touchesPlace && current) return { ok: true, data };
  const where = countryName(country, locale);
  const zip = data.zip !== undefined ? data.zip : current?.zip ?? null;
  const tidy = normalisePostal(country, zip);
  if (tidy === null) {
    return { ok: false, field: "zip", message: tr(locale, "postcodeFormat", { country: where, example: postalFor(country).example ?? "" }) };
  }
  out.zip = tidy || null;
  const city = (data.city !== undefined ? data.city : current?.city ?? null)?.trim() || null;
  if (!city) return { ok: false, field: "city", message: tr(locale, "needTown") };
  // Most exact first: the postcode via Google, then the town offline, then the town via Google.
  const town = resolvePlaceIn(city, country);
  const enName = countryName(country, "en");
  const point =
    (tidy ? await geocodeWithPlaces(tidy, country, enName) : null) ??
    (town ? { lat: town.latitude, lng: town.longitude } : null) ??
    (await geocodeWithPlaces(city, country, enName));
  if (!point) return { ok: false, field: "city", message: tr(locale, "townNotFound", { town: city, country: where }) };
  out.lat = point.lat;
  out.lng = point.lng;
  return { ok: true, data: out };
}

export const shopsRouter = Router();

const appUrl = (req: Request) => process.env.APP_URL ?? `${req.protocol}://${req.get("host")}`;

const ACTIVE: BookingStatus[] = ["requested", "accepted", "in_progress", "ready"];

/** What the public (and players) may see about a shop. */
export function publicShop(s: Shop, extra: Record<string, unknown> = {}) {
  return {
    id: s.id,
    slug: s.slug,
    name: s.name,
    tagline: s.tagline,
    bio: s.bio,
    address: s.address,
    city: s.city,
    state: s.state,
    /** Always set: null in the database means the US. */
    country: countryOf(s.country),
    currency: s.currency ?? currencyFor(s.country),
    phone: s.phone,
    email: s.email,
    website: s.website,
    certifications: s.certifications,
    machine: s.machine,
    openingHours: s.openingHours,
    labourCents: s.labourCents,
    rushCents: s.rushCents,
    turnaroundHours: s.turnaroundHours,
    acceptingBookings: s.acceptingBookings,
    pro: s.plan === "pro",
    isDemo: s.isDemo,
    /** Run by the team behind 10IS (Hevini). Players always see this; it never changes order or limits. */
    affiliatedWith10is: s.affiliatedWith10is,
    ...extra,
  };
}

export async function shopRatings(shopIds: number[]) {
  if (!shopIds.length) return new Map<number, { avg: number | null; count: number; jobs: number }>();
  const rows = await db
    .select({
      shopId: bookings.shopId,
      avg: sql<number | null>`avg(${bookings.rating})::float`,
      count: sql<number>`count(${bookings.rating})::int`,
      jobs: sql<number>`count(*) filter (where ${bookings.status} in ('ready','collected'))::int`,
    })
    .from(bookings)
    .where(inArray(bookings.shopId, shopIds))
    .groupBy(bookings.shopId);
  return new Map(rows.map((r) => [r.shopId, { avg: r.avg ? Math.round(r.avg * 10) / 10 : null, count: r.count, jobs: r.jobs }]));
}

// ═══ Public directory ═══════════════════════════════════════════════════════

shopsRouter.get(
  "/api/shops",
  asyncHandler(async (req, res) => {
    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase().slice(0, 60) : "";
    let rows = await db.select().from(shops).where(eq(shops.listed, true)).orderBy(shops.name);
    if (q) rows = rows.filter((s) => [s.name, s.city, s.address].some((f) => f?.toLowerCase().includes(q)));
    const ratings = await shopRatings(rows.map((r) => r.id));
    // Sorted by name and distance-free for now. Never by plan: paying doesn't buy rank.
    res.json(rows.map((s) => publicShop(s, { rating: ratings.get(s.id) ?? { avg: null, count: 0, jobs: 0 } })));
  }),
);

shopsRouter.get(
  "/api/shops/:slug",
  asyncHandler(async (req, res) => {
    const [shop] = await db.select().from(shops).where(eq(shops.slug, String(req.params.slug).toLowerCase()));
    if (!shop) return res.status(404).json({ message: "Shop not found" });
    // Hidden by an admin: only its owner (and admins) can still open it.
    if (!shop.listed) {
      const viewer = await loadUser(req);
      if (!viewer || (viewer.id !== shop.ownerUserId && !viewer.isAdmin)) return res.status(404).json({ message: "Shop not found" });
    }
    const ratings = await shopRatings([shop.id]);
    const popular = await db
      .select({ id: strings.id, brandName: strings.brandName, model: strings.model, family: strings.family, n: sql<number>`count(*)::int` })
      .from(bookings)
      .innerJoin(strings, eq(strings.id, bookings.stringId))
      .where(eq(bookings.shopId, shop.id))
      .groupBy(strings.id)
      .orderBy(desc(sql`count(*)`))
      .limit(5);
    const programs = await db
      .select({
        id: samplePrograms.id,
        title: samplePrograms.title,
        pitch: samplePrograms.pitch,
        brandName: brands.name,
        stringId: samplePrograms.stringId,
        model: strings.model,
        unitsLeft: sql<number>`(${samplePrograms.unitsTotal} - (select count(*) from bookings b where b.sample_program_id = ${samplePrograms.id} and b.status not in ('cancelled','declined')))::int`,
      })
      .from(sampleProgramShops)
      .innerJoin(samplePrograms, eq(samplePrograms.id, sampleProgramShops.programId))
      .innerJoin(brands, eq(brands.id, samplePrograms.brandId))
      .innerJoin(strings, eq(strings.id, samplePrograms.stringId))
      .where(and(eq(sampleProgramShops.shopId, shop.id), eq(samplePrograms.status, "active")));
    res.json(
      publicShop(shop, {
        rating: ratings.get(shop.id) ?? { avg: null, count: 0, jobs: 0 },
        popularStrings: popular.filter((p) => p.n >= 2).map(({ n: _n, ...p }) => p),
        // Only ever false for the owner or an admin (everyone else gets a 404).
        listed: shop.listed,
        samplePrograms: programs.filter((p) => p.unitsLeft > 0),
      }),
    );
  }),
);

// ═══ Player bookings ════════════════════════════════════════════════════════

shopsRouter.post(
  "/api/shops/:slug/bookings",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(bookingInputSchema, req.body, res);
    if (!data) return;
    const [shop] = await db.select().from(shops).where(eq(shops.slug, String(req.params.slug).toLowerCase()));
    if (!shop || !shop.listed) return res.status(404).json({ message: "Shop not found" });
    if (shop.ownerUserId === user.id) return res.status(400).json({ message: "That's your own shop — add it as a walk-in from your queue." });
    if (!shop.acceptingBookings) return res.status(409).json({ message: `${shop.name} isn't taking online bookings right now.` });
    if (shop.plan === "free" && (await bookingsThisMonth(shop.id)) >= FREE_SHOP_MONTHLY_BOOKINGS) {
      return res.status(409).json({ message: `${shop.name} is fully booked online this month. Call them to drop off.` });
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    if (data.dropOffAt.getTime() < today.getTime()) return res.status(400).json({ message: "Pick a drop-off day from today on.", field: "dropOffAt" });
    if (data.dropOffAt.getTime() > Date.now() + 60 * 86_400_000) return res.status(400).json({ message: "Book within the next 60 days.", field: "dropOffAt" });

    let racketLabel = data.racketLabel;
    let savedRacketId: number | null = null;
    if (data.savedRacketId) {
      const [r] = await db.select().from(savedRackets).where(and(eq(savedRackets.id, data.savedRacketId), eq(savedRackets.userId, user.id)));
      if (!r) return res.status(400).json({ message: "That racket isn't in your bag.", field: "savedRacketId" });
      savedRacketId = r.id;
      racketLabel = racketLabel || [r.nickname, [r.brand, r.model].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
    }
    if (!racketLabel) return res.status(400).json({ message: "Which racket? Pick one from your bag or name it.", field: "racketLabel" });

    let [string] = data.stringId ? await db.select().from(strings).where(eq(strings.id, data.stringId)) : [];
    if (data.stringId && !string) return res.status(400).json({ message: "Unknown string", field: "stringId" });
    // "Book this setup" sends the AI's wording ("Luxilon ALU Power 125"); link it to the catalog when it names one.
    if (!string && data.mains) [string] = await matchCatalog([data.mains]);
    const mains = data.mains ?? (string ? `${string.brandName} ${string.model}` : null);

    // Sample installs must be at a participating shop and within the program's units.
    let sampleProgramId: number | null = null;
    if (data.sampleProgramId) {
      const [p] = await db
        .select({ program: samplePrograms })
        .from(sampleProgramShops)
        .innerJoin(samplePrograms, eq(samplePrograms.id, sampleProgramShops.programId))
        .where(and(eq(sampleProgramShops.shopId, shop.id), eq(samplePrograms.id, data.sampleProgramId), eq(samplePrograms.status, "active")));
      if (!p) return res.status(400).json({ message: "That sample isn't available at this shop.", field: "sampleProgramId" });
      const [{ used }] = await db
        .select({ used: sql<number>`count(*)::int` })
        .from(bookings)
        .where(and(eq(bookings.sampleProgramId, p.program.id), notInArray(bookings.status, ["cancelled", "declined"])));
      if (used >= p.program.unitsTotal) return res.status(409).json({ message: "This sample program has run out." });
      const [already] = await db
        .select({ id: bookings.id })
        .from(bookings)
        .where(and(eq(bookings.sampleProgramId, p.program.id), eq(bookings.playerUserId, user.id), notInArray(bookings.status, ["cancelled", "declined"])));
      if (already) return res.status(409).json({ message: "You've already claimed this sample." });
      sampleProgramId = p.program.id;
    }

    let affiliateClickId: number | null = null;
    if (data.affiliateCode) {
      const [click] = await db.select().from(affiliateClicks).where(eq(affiliateClicks.code, data.affiliateCode));
      if (click && !click.convertedAt) affiliateClickId = click.id;
    }

    const rush = !!data.rush;
    const supplies = !!data.playerSuppliesString;
    const sample = sampleProgramId !== null;
    const priceCents = sample ? 0 : priceFor(shop, string, { rush, supplies });
    const [booking] = await db
      .insert(bookings)
      .values({
        shopId: shop.id,
        playerUserId: user.id,
        savedRacketId,
        customerName: [user.firstName, user.lastName].filter(Boolean).join(" ") || user.email.split("@")[0],
        customerEmail: user.email,
        racketLabel,
        stringId: string?.id ?? null,
        mains,
        crosses: data.crosses,
        gauge: data.gauge,
        tensionMains: data.tensionMains,
        tensionCrosses: data.tensionCrosses ?? data.tensionMains,
        playerSuppliesString: supplies,
        rush,
        dropOffAt: data.dropOffAt,
        dueAt: dueFrom(data.dropOffAt, shop, rush),
        priceCents,
        notes: data.notes,
        shareHistory: data.shareHistory ?? true,
        recommendationRunId: data.recommendationRunId ?? null,
        sampleProgramId,
        affiliateClickId,
        source: sample ? "sample" : (data.source ?? "app"),
        statusLog: [{ status: "requested", at: new Date().toISOString() }],
      })
      .returning();
    if (affiliateClickId) {
      await db
        .update(affiliateClicks)
        .set({ convertedAt: new Date(), orderCents: priceCents })
        .where(eq(affiliateClicks.id, affiliateClickId));
    }
    if (string) {
      await recordSignals([{ stringId: string.id, kind: sample ? "sample" : "booked", player: user.id, region: shop.city }]);
    }
    res.status(201).json(booking);
  }),
);

async function playerBooking(id: number, userId: number) {
  const [row] = await db
    .select({ booking: bookings, shop: shops })
    .from(bookings)
    .innerJoin(shops, eq(shops.id, bookings.shopId))
    .where(and(eq(bookings.id, id), eq(bookings.playerUserId, userId)));
  return row;
}

function playerView(b: Booking, s: Shop) {
  const { shopNotes: _internal, affiliateClickId: _a, ...rest } = b;
  return { ...rest, shopNotes: b.status === "ready" || b.status === "collected" ? b.shopNotes : null, shop: publicShop(s) };
}

shopsRouter.get(
  "/api/bookings",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const rows = await db
      .select({ booking: bookings, shop: shops })
      .from(bookings)
      .innerJoin(shops, eq(shops.id, bookings.shopId))
      .where(eq(bookings.playerUserId, user.id))
      .orderBy(desc(bookings.createdAt))
      .limit(100);
    res.json(rows.map((r) => playerView(r.booking, r.shop)));
  }),
);

/**
 * Prefill for "Book a restring" — used when a reminder fires. Suggests the
 * shop that strung this racket last and the setup it was strung with.
 */
shopsRouter.get(
  "/api/bookings/suggest",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const racketId = parseId(String(req.query.racketId ?? ""));
    let lastShop: Shop | undefined;
    let prefill: Record<string, unknown> | null = null;
    let invitable: { savedStringerId: number; name: string } | null = null;
    if (racketId) {
      const [job] = await db
        .select({ job: stringJobs, stringer: savedStringers })
        .from(stringJobs)
        .leftJoin(savedStringers, eq(savedStringers.id, stringJobs.stringerId))
        .where(and(eq(stringJobs.savedRacketId, racketId), eq(stringJobs.userId, user.id)))
        .orderBy(desc(stringJobs.strungAt))
        .limit(1);
      if (job) {
        // Hand-logged jobs only have text ("Wilson NXT"); resolve it so the estimate includes the string.
        const stringId = job.job.stringId ?? (job.job.mains ? (await matchCatalog([job.job.mains]))[0]?.id ?? null : null);
        prefill = {
          stringId,
          mains: job.job.mains,
          crosses: job.job.crosses,
          gauge: job.job.gauge,
          tensionMains: job.job.tensionMains,
          tensionCrosses: job.job.tensionCrosses,
        };
        if (job.stringer?.shopId) [lastShop] = await db.select().from(shops).where(eq(shops.id, job.stringer.shopId));
        // Their usual stringer isn't on 10IS yet: offer an invite instead of a stranger's shop.
        else if (job.stringer) invitable = { savedStringerId: job.stringer.id, name: job.stringer.stringerName };
      }
    }
    if (!lastShop && !invitable) {
      const [b] = await db
        .select({ shop: shops })
        .from(bookings)
        .innerJoin(shops, eq(shops.id, bookings.shopId))
        .where(eq(bookings.playerUserId, user.id))
        .orderBy(desc(bookings.createdAt))
        .limit(1);
      lastShop = b?.shop;
    }
    // A shop an admin hid can't take new bookings; send them to the directory instead.
    res.json({ shop: lastShop?.listed ? publicShop(lastShop) : null, prefill, invitable });
  }),
);

shopsRouter.get(
  "/api/bookings/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const row = id ? await playerBooking(id, currentUser(req).id) : undefined;
    if (!row) return res.status(404).json({ message: "Booking not found" });
    res.json(playerView(row.booking, row.shop));
  }),
);

shopsRouter.post(
  "/api/bookings/:id/cancel",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const row = id ? await playerBooking(id, currentUser(req).id) : undefined;
    if (!row) return res.status(404).json({ message: "Booking not found" });
    if (!["requested", "accepted"].includes(row.booking.status)) {
      return res.status(409).json({ message: "It's already on the machine — call the shop to change it." });
    }
    const [b] = await db
      .update(bookings)
      .set({ status: "cancelled", statusLog: [...row.booking.statusLog, { status: "cancelled", at: new Date().toISOString(), note: "Canceled by player" }], updatedAt: new Date() })
      .where(eq(bookings.id, row.booking.id))
      .returning();
    res.json(playerView(b, row.shop));
  }),
);

shopsRouter.post(
  "/api/bookings/:id/rate",
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const id = parseId(req.params.id);
    const data = parseBody(z.object({ rating: z.number().int().min(1).max(5) }), req.body, res);
    if (!data) return;
    const row = id ? await playerBooking(id, user.id) : undefined;
    if (!row) return res.status(404).json({ message: "Booking not found" });
    if (!["ready", "collected"].includes(row.booking.status)) return res.status(409).json({ message: "Rate it once you've hit with it." });
    const first = row.booking.rating == null;
    const [b] = await db.update(bookings).set({ rating: data.rating, updatedAt: new Date() }).where(eq(bookings.id, row.booking.id)).returning();
    if (b.stringJobId) await db.update(stringJobs).set({ rating: data.rating }).where(and(eq(stringJobs.id, b.stringJobId), eq(stringJobs.userId, user.id)));
    if (first && b.stringId) await recordSignals([{ stringId: b.stringId, kind: "rated", rating: data.rating, player: user.id, region: row.shop.city, sampled: !!b.sampleProgramId }]);
    res.json(playerView(b, row.shop));
  }),
);

// ═══ Stringer: my shop ══════════════════════════════════════════════════════

shopsRouter.use("/api/shop", requireAuth);

async function requireShop(req: Request): Promise<Shop> {
  const shop = await shopForOwner(currentUser(req).id);
  if (!shop) throw httpError(404, "You don't have a shop yet.");
  return shop;
}

shopsRouter.post(
  "/api/shop",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    if (await shopForOwner(user.id)) return res.status(409).json({ message: "You already have a shop." });
    const data = parseBody(shopInputSchema, req.body, res);
    if (!data) return;
    if (data.slug) {
      const [taken] = await db.select({ id: shops.id }).from(shops).where(eq(shops.slug, data.slug));
      if (taken) return res.status(409).json({ message: "That address is taken.", field: "slug" });
    }
    const { inviteCode, ...raw } = data;
    const placed = await placeShop(req, raw);
    if (!placed.ok) return res.status(400).json({ message: placed.message, field: placed.field });
    const fields = placed.data;
    const slug = fields.slug ?? (await uniqueSlug(shops, fields.name));
    const [shop] = await db
      .insert(shops)
      .values({ ...fields, slug, ownerUserId: user.id, email: fields.email ?? user.email })
      .returning();
    if (inviteCode) await acceptInvite(inviteCode, shop, user.id);
    res.status(201).json(shop);
  }),
);

shopsRouter.get(
  "/api/shop/me",
  asyncHandler(async (req, res) => {
    const shop = await shopForOwner(currentUser(req).id);
    if (!shop) return res.json({ shop: null });
    const [counts] = await db
      .select({
        active: sql<number>`count(*) filter (where ${bookings.status} in ('requested','accepted','in_progress','ready'))::int`,
        requested: sql<number>`count(*) filter (where ${bookings.status} = 'requested')::int`,
        ready: sql<number>`count(*) filter (where ${bookings.status} = 'ready')::int`,
        dueToday: sql<number>`count(*) filter (where ${bookings.status} in ('accepted','in_progress') and ${bookings.dueAt} < now() + interval '1 day')::int`,
      })
      .from(bookings)
      .where(eq(bookings.shopId, shop.id));
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const [growth] = await db
      .select({
        linkedCustomers: sql<number>`count(distinct ${bookings.playerUserId}) filter (where ${bookings.source} = 'walk-in')::int`,
        remindersThisMonth: sql<number>`count(*) filter (where ${bookings.source} = 'reminder' and ${bookings.createdAt} >= ${monthStart})::int`,
        notLinked: sql<number>`count(*) filter (where ${bookings.source} = 'walk-in' and ${bookings.playerUserId} is null and ${bookings.status} not in ('cancelled','declined'))::int`,
      })
      .from(bookings)
      .where(eq(bookings.shopId, shop.id));
    res.json({
      shop,
      counts,
      growth,
      usage: { bookingsThisMonth: await bookingsThisMonth(shop.id), limit: shop.plan === "pro" ? null : FREE_SHOP_MONTHLY_BOOKINGS },
      plans: SHOP_PLANS,
    });
  }),
);

shopsRouter.patch(
  "/api/shop",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    const data = parseBody(shopInputSchema.partial(), req.body, res);
    if (!data) return;
    if (data.slug && data.slug !== shop.slug) {
      const [taken] = await db.select({ id: shops.id }).from(shops).where(and(eq(shops.slug, data.slug), ne(shops.id, shop.id)));
      if (taken) return res.status(409).json({ message: "That address is taken.", field: "slug" });
    }
    const placed = await placeShop(req, data, shop);
    if (!placed.ok) return res.status(400).json({ message: placed.message, field: placed.field });
    const [updated] = await db.update(shops).set(placed.data).where(eq(shops.id, shop.id)).returning();
    res.json(updated);
  }),
);

function queueItem(b: Booking, extra: Record<string, unknown> = {}) {
  return { ...b, ...extra };
}

shopsRouter.get(
  "/api/shop/queue",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    const view = req.query.view === "done" ? "done" : "active";
    const rows = await db
      .select({ booking: bookings, string: strings })
      .from(bookings)
      .leftJoin(strings, eq(strings.id, bookings.stringId))
      .where(and(eq(bookings.shopId, shop.id), view === "active" ? inArray(bookings.status, ACTIVE) : notInArray(bookings.status, ACTIVE)))
      .orderBy(view === "active" ? bookings.dueAt : desc(bookings.updatedAt))
      .limit(view === "active" ? 200 : 60);
    const programIds = [...new Set(rows.map((r) => r.booking.sampleProgramId).filter((x): x is number => !!x))];
    const progs = programIds.length
      ? await db.select({ id: samplePrograms.id, title: samplePrograms.title, fee: samplePrograms.installFeeCents }).from(samplePrograms).where(inArray(samplePrograms.id, programIds))
      : [];
    const byProg = new Map(progs.map((p) => [p.id, { ...p, payoutCents: Math.round((p.fee * (100 - SAMPLE_PLATFORM_FEE_PCT)) / 100) }]));
    res.json(
      rows.map((r) =>
        queueItem(r.booking, {
          string: r.string ? { id: r.string.id, brandName: r.string.brandName, model: r.string.model, family: r.string.family } : null,
          sample: r.booking.sampleProgramId ? byProg.get(r.booking.sampleProgramId) ?? null : null,
        }),
      ),
    );
  }),
);

async function shopBooking(shop: Shop, id: number | null) {
  if (!id) return undefined;
  const [b] = await db.select().from(bookings).where(and(eq(bookings.id, id), eq(bookings.shopId, shop.id)));
  return b;
}

shopsRouter.get(
  "/api/shop/bookings/:id",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    const b = await shopBooking(shop, parseId(req.params.id));
    if (!b) return res.status(404).json({ message: "Job not found" });

    // This shop's own past jobs for the same racket (or the same walk-in customer).
    const sameCustomer = b.savedRacketId
      ? eq(bookings.savedRacketId, b.savedRacketId)
      : b.customerEmail
        ? eq(bookings.customerEmail, b.customerEmail)
        : eq(bookings.customerName, b.customerName);
    const atThisShop = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.shopId, shop.id), sameCustomer, ne(bookings.id, b.id), inArray(bookings.status, ["ready", "collected"])))
      .orderBy(desc(bookings.dropOffAt))
      .limit(20);

    // The racket's full history from every stringer: only with the player's consent, and only on Shop Pro.
    let fullHistory: unknown[] | null = null;
    let historyState: "shared" | "not-shared" | "locked" | "none" = "none";
    if (b.playerUserId && b.savedRacketId) {
      if (!b.shareHistory) historyState = "not-shared";
      else if (shop.plan !== "pro") historyState = "locked";
      else {
        historyState = "shared";
        const jobs = await db
          .select({ job: stringJobs, stringerName: savedStringers.stringerName })
          .from(stringJobs)
          .leftJoin(savedStringers, eq(savedStringers.id, stringJobs.stringerId))
          .where(and(eq(stringJobs.savedRacketId, b.savedRacketId), eq(stringJobs.userId, b.playerUserId)))
          .orderBy(desc(stringJobs.strungAt))
          .limit(12);
        fullHistory = jobs.map((j) => ({
          id: j.job.id,
          strungAt: j.job.strungAt,
          mains: j.job.mains,
          crosses: j.job.crosses,
          gauge: j.job.gauge,
          tensionMains: j.job.tensionMains,
          tensionCrosses: j.job.tensionCrosses,
          rating: j.job.rating,
          stringerName: j.stringerName ?? null,
          // Players' private notes stay private.
        }));
      }
    }
    const [racket] = b.savedRacketId && b.playerUserId
      ? await db
          .select({ brand: savedRackets.brand, model: savedRackets.model, headSize: savedRackets.headSize, stringPattern: savedRackets.stringPattern })
          .from(savedRackets)
          .where(eq(savedRackets.id, b.savedRacketId))
      : [];
    const [string] = b.stringId ? await db.select().from(strings).where(eq(strings.id, b.stringId)) : [];
    const [sample] = b.sampleProgramId ? await db.select().from(samplePrograms).where(eq(samplePrograms.id, b.sampleProgramId)) : [];
    res.json({
      booking: b,
      claim: await claimInfo(b, shop, req),
      racket: racket ?? null,
      string: string ?? null,
      sample: sample ? { id: sample.id, title: sample.title, payoutCents: Math.round((sample.installFeeCents * (100 - SAMPLE_PLATFORM_FEE_PCT)) / 100) } : null,
      atThisShop,
      fullHistory,
      historyState,
      next: NEXT_STATUS[b.status],
    });
  }),
);

shopsRouter.post(
  "/api/shop/bookings/:id/status",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    const data = parseBody(
      z.object({
        status: z.enum(["requested", "accepted", "in_progress", "ready", "collected", "cancelled", "declined"]),
        note: z.string().trim().max(300).optional(),
      }),
      req.body,
      res,
    );
    if (!data) return;
    const b = await shopBooking(shop, parseId(req.params.id));
    if (!b) return res.status(404).json({ message: "Job not found" });
    if (!NEXT_STATUS[b.status].includes(data.status)) {
      return res.status(409).json({ message: `Can't go from ${b.status.replace("_", " ")} to ${data.status.replace("_", " ")}.` });
    }
    // Move the status only if nobody else moved it since we read it (a double tap, two devices).
    // The winner alone writes the job to the player's bag, so it can't be added twice.
    let [updated] = await db
      .update(bookings)
      .set({
        status: data.status,
        statusLog: [...b.statusLog, { status: data.status, at: new Date().toISOString(), ...(data.note ? { note: data.note } : {}) }],
        updatedAt: new Date(),
      })
      .where(and(eq(bookings.id, b.id), eq(bookings.status, b.status)))
      .returning();
    if (!updated) return res.status(409).json({ message: "This job was just updated. Refresh to see where it is." });
    if (data.status === "ready" && !b.stringJobId) {
      let stringJobId: number | null;
      try {
        stringJobId = await writeJobToBag(b, shop);
      } catch (err) {
        // Put the job back where it was, so the shop can tap "Ready" again instead of being stuck.
        await db.update(bookings).set({ status: b.status, statusLog: b.statusLog }).where(and(eq(bookings.id, b.id), eq(bookings.status, "ready")));
        throw err;
      }
      if (b.stringId) await recordSignals([{ stringId: b.stringId, kind: "installed", player: b.playerUserId ?? `walkin:${shop.id}:${b.customerName}`, region: shop.city, sampled: !!b.sampleProgramId }]);
      if (stringJobId) [updated] = await db.update(bookings).set({ stringJobId }).where(eq(bookings.id, b.id)).returning();
    }
    await notifyPlayer(updated, shop, data.status);
    res.json({ ...updated, next: NEXT_STATUS[updated.status] });
  }),
);

shopsRouter.patch(
  "/api/shop/bookings/:id",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    const data = parseBody(
      z.object({
        shopNotes: z.string().trim().max(600).nullable().optional(),
        priceCents: z.coerce.number().int().min(0).max(100000).optional(),
        mains: z.string().trim().max(120).nullable().optional(),
        crosses: z.string().trim().max(120).nullable().optional(),
        tensionMains: z.coerce.number().min(20).max(90).nullable().optional(),
        tensionCrosses: z.coerce.number().min(20).max(90).nullable().optional(),
        dueAt: z.coerce.date().optional(),
      }),
      req.body,
      res,
    );
    if (!data) return;
    const b = await shopBooking(shop, parseId(req.params.id));
    if (!b) return res.status(404).json({ message: "Job not found" });
    const [updated] = await db.update(bookings).set({ ...data, updatedAt: new Date() }).where(eq(bookings.id, b.id)).returning();
    res.json(updated);
  }),
);

/**
 * A walk-in with an email makes 10IS write to that address, and any account can open a shop. A busy shop
 * logs a few dozen a day; this stops a script from using the form to mail strangers.
 */
// Runs after the /api/shop requireAuth above, so req.user is set.
const walkInLimit = rateLimit({ windowMs: 24 * 60 * 60_000, max: 150, key: (req) => `walkin${req.user?.id ?? req.ip}` });

shopsRouter.post(
  "/api/shop/walk-ins",
  walkInLimit,
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    const data = parseBody(walkInInputSchema, req.body, res);
    if (!data) return;
    const [string] = data.stringId ? await db.select().from(strings).where(eq(strings.id, data.stringId)) : [];
    const dropOffAt = data.dropOffAt ?? new Date();
    const rush = !!data.rush;
    const [b] = await db
      .insert(bookings)
      .values({
        shopId: shop.id,
        customerName: data.customerName,
        customerEmail: data.customerEmail,
        customerPhone: data.customerPhone,
        racketLabel: data.racketLabel,
        stringId: string?.id ?? null,
        mains: data.mains ?? (string ? `${string.brandName} ${string.model}` : null),
        crosses: data.crosses,
        gauge: data.gauge,
        tensionMains: data.tensionMains,
        tensionCrosses: data.tensionCrosses ?? data.tensionMains,
        playerSuppliesString: !!data.playerSuppliesString,
        rush,
        dropOffAt,
        dueAt: dueFrom(dropOffAt, shop, rush),
        status: "accepted",
        priceCents: priceFor(shop, string, { rush, supplies: !!data.playerSuppliesString }),
        notes: data.notes,
        shareHistory: false,
        source: "walk-in",
        claimCode: newCode(),
        statusLog: [{ status: "accepted", at: new Date().toISOString(), note: "Walk-in" }],
      })
      .returning();
    // An email on the job means 10IS sends the racket link with the "accepted" and "ready" notes.
    await notifyPlayer(b, shop, "accepted");
    res.status(201).json(b);
  }),
);

/** Regulars, and — on Shop Pro — which of them are due a restring. */
shopsRouter.get(
  "/api/shop/customers",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    const rows = await db
      .select()
      .from(bookings)
      .where(and(eq(bookings.shopId, shop.id), inArray(bookings.status, ["ready", "collected"])))
      .orderBy(desc(bookings.dropOffAt));
    const groups = new Map<string, { key: string; name: string; email: string | null; phone: string | null; playerUserId: number | null; jobs: number; spentCents: number; lastAt: string; rackets: Map<number | string, { label: string; savedRacketId: number | null }> }>();
    for (const b of rows) {
      const key = b.playerUserId ? `u${b.playerUserId}` : `w:${(b.customerEmail ?? b.customerName).toLowerCase()}`;
      let g = groups.get(key);
      if (!g) {
        g = { key, name: b.customerName, email: b.customerEmail, phone: b.customerPhone, playerUserId: b.playerUserId, jobs: 0, spentCents: 0, lastAt: b.dropOffAt.toISOString(), rackets: new Map() };
        groups.set(key, g);
      }
      g.jobs++;
      g.spentCents += b.priceCents ?? 0;
      g.rackets.set(b.savedRacketId ?? b.racketLabel, { label: b.racketLabel, savedRacketId: b.savedRacketId });
    }
    const pro = shop.plan === "pro";
    const out = [];
    for (const g of groups.values()) {
      let due: Array<{ label: string; status: string; daysLeft: number | null }> = [];
      if (pro && g.playerUserId) {
        for (const r of g.rackets.values()) {
          if (!r.savedRacketId) continue;
          const [racket] = await db.select().from(savedRackets).where(eq(savedRackets.id, r.savedRacketId));
          if (!racket) continue;
          const [job] = await db.select().from(stringJobs).where(eq(stringJobs.savedRacketId, racket.id)).orderBy(desc(stringJobs.strungAt)).limit(1);
          const state = reminderState({
            hoursPerWeek: racket.hoursPerWeek,
            restringIntervalDays: racket.restringIntervalDays,
            mains: job?.mains,
            crosses: job?.crosses,
            lastStrungAt: job?.strungAt ?? null,
          });
          if (state.status === "overdue" || state.status === "due-soon") due.push({ label: r.label, status: state.status, daysLeft: state.daysLeft });
        }
      }
      out.push({
        key: g.key,
        name: g.name,
        email: g.email,
        phone: g.phone,
        app: !!g.playerUserId,
        jobs: g.jobs,
        spentCents: g.spentCents,
        lastAt: g.lastAt,
        rackets: [...g.rackets.values()].map((r) => r.label),
        due: pro ? due : null,
      });
    }
    out.sort((a, b) => (b.due?.length ?? 0) - (a.due?.length ?? 0) || b.jobs - a.jobs);
    res.json({ pro, customers: out });
  }),
);

shopsRouter.get(
  "/api/shop/insights",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    if (shop.plan !== "pro") return res.status(403).json({ message: "Shop insights come with Shop Pro.", upgrade: true });
    const done = and(eq(bookings.shopId, shop.id), inArray(bookings.status, ["ready", "collected"]));
    const monthly = await db
      .select({
        month: sql<string>`to_char(date_trunc('month', ${bookings.dropOffAt}), 'YYYY-MM')`,
        jobs: sql<number>`count(*)::int`,
        revenueCents: sql<number>`coalesce(sum(${bookings.priceCents}),0)::int`,
        app: sql<number>`count(*) filter (where ${bookings.playerUserId} is not null)::int`,
      })
      .from(bookings)
      .where(and(done, sql`${bookings.dropOffAt} > now() - interval '6 months'`))
      .groupBy(sql`1`)
      .orderBy(sql`1`);
    const topStrings = await db
      .select({ brandName: strings.brandName, model: strings.model, jobs: sql<number>`count(*)::int`, avgRating: sql<number | null>`round(avg(${bookings.rating})::numeric,1)::float` })
      .from(bookings)
      .innerJoin(strings, eq(strings.id, bookings.stringId))
      .where(done)
      .groupBy(strings.id)
      .orderBy(desc(sql`count(*)`))
      .limit(8);
    const [repeat] = await db
      .select({
        customers: sql<number>`count(distinct coalesce(${bookings.playerUserId}::text, ${bookings.customerName}))::int`,
        repeaters: sql<number>`(select count(*)::int from (select coalesce(player_user_id::text, customer_name) k from bookings where shop_id = ${shop.id} and status in ('ready','collected') group by 1 having count(*) > 1) t)`,
        avgRating: sql<number | null>`round(avg(${bookings.rating})::numeric,1)::float`,
        sampleInstalls: sql<number>`count(*) filter (where ${bookings.sampleProgramId} is not null)::int`,
      })
      .from(bookings)
      .where(done);
    const samplePayout = await db
      .select({ cents: sql<number>`coalesce(sum(${samplePrograms.installFeeCents}),0)::int` })
      .from(bookings)
      .innerJoin(samplePrograms, eq(samplePrograms.id, bookings.sampleProgramId))
      .where(done);
    res.json({
      monthly,
      topStrings,
      repeatRate: repeat.customers ? Math.round((repeat.repeaters / repeat.customers) * 100) : null,
      customers: repeat.customers,
      avgRating: repeat.avgRating,
      sampleInstalls: repeat.sampleInstalls,
      samplePayoutCents: Math.round(((samplePayout[0]?.cents ?? 0) * (100 - SAMPLE_PLATFORM_FEE_PCT)) / 100),
    });
  }),
);

// ─── Sample programs a shop can join ──────────────────────────────────────

shopsRouter.get(
  "/api/shop/programs",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    const rows = await db
      .select({ program: samplePrograms, brandName: brands.name, string: strings })
      .from(samplePrograms)
      .innerJoin(brands, eq(brands.id, samplePrograms.brandId))
      .innerJoin(strings, eq(strings.id, samplePrograms.stringId))
      .where(eq(samplePrograms.status, "active"));
    const joined = new Set(
      (await db.select({ id: sampleProgramShops.programId }).from(sampleProgramShops).where(eq(sampleProgramShops.shopId, shop.id))).map((r) => r.id),
    );
    res.json({
      pro: shop.plan === "pro",
      feePct: SAMPLE_PLATFORM_FEE_PCT,
      programs: rows.map((r) => ({
        id: r.program.id,
        title: r.program.title,
        pitch: r.program.pitch,
        brandName: r.brandName,
        string: { id: r.string.id, brandName: r.string.brandName, model: r.string.model, family: r.string.family },
        payoutCents: Math.round((r.program.installFeeCents * (100 - SAMPLE_PLATFORM_FEE_PCT)) / 100),
        joined: joined.has(r.program.id),
      })),
    });
  }),
);

shopsRouter.post(
  "/api/shop/programs/:id/join",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    if (shop.plan !== "pro") return res.status(403).json({ message: "Paid sample installs come with Shop Pro.", upgrade: true });
    const id = parseId(req.params.id);
    const [p] = id ? await db.select().from(samplePrograms).where(and(eq(samplePrograms.id, id), eq(samplePrograms.status, "active"))) : [];
    if (!p) return res.status(404).json({ message: "Program not found" });
    await db.insert(sampleProgramShops).values({ programId: p.id, shopId: shop.id }).onConflictDoNothing();
    res.json({ joined: true });
  }),
);

shopsRouter.post(
  "/api/shop/programs/:id/leave",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    const id = parseId(req.params.id);
    if (id) await db.delete(sampleProgramShops).where(and(eq(sampleProgramShops.programId, id), eq(sampleProgramShops.shopId, shop.id)));
    res.json({ joined: false });
  }),
);

// ─── Shop Pro billing (Stripe test mode) ────────────────────────────────────

shopsRouter.post(
  "/api/shop/checkout",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const shop = await requireShop(req);
    if (shop.plan === "pro") return res.status(400).json({ message: "You're already on Shop Pro." });
    const extra = checkoutOptions(req, { country: shop.country, hasCustomer: !!shop.stripeCustomerId, business: true });
    const session = await getStripe().checkout.sessions.create({
      ...extra.session,
      mode: "subscription",
      customer: shop.stripeCustomerId ?? undefined,
      customer_email: shop.stripeCustomerId ? undefined : user.email,
      client_reference_id: String(user.id),
      line_items: [
        {
          price_data: {
            currency: "usd",
            product_data: { name: "10IS Shop Pro" },
            unit_amount: SHOP_PLANS.pro.amountCents,
            ...extra.taxBehavior,
            recurring: { interval: "month" },
          },
          quantity: 1,
        },
      ],
      success_url: `${appUrl(req)}/shop/billing?session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${appUrl(req)}/shop/billing`,
      metadata: { kind: "shop", shopId: String(shop.id), userId: String(user.id) },
      subscription_data: { metadata: { kind: "shop", shopId: String(shop.id) } },
    });
    res.json({ url: session.url });
  }),
);

shopsRouter.post(
  "/api/shop/checkout/verify",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    const data = parseBody(z.object({ session_id: z.string().min(1).max(300) }), req.body, res);
    if (!data) return;
    const session = await getStripe().checkout.sessions.retrieve(data.session_id);
    if (session.metadata?.kind !== "shop" || session.metadata?.shopId !== String(shop.id)) {
      return res.status(403).json({ message: "This payment belongs to a different shop." });
    }
    const applied = await applyBusinessCheckout(session);
    if (!applied) return res.status(402).json({ message: "This payment isn't active. If you canceled Shop Pro, start a new checkout." });
    const updated = applied.row;
    res.json({ shop: updated });
  }),
);

shopsRouter.post(
  "/api/shop/billing-portal",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    if (!shop.stripeCustomerId) return res.status(400).json({ message: "No billing history yet." });
    const portal = await getStripe().billingPortal.sessions.create({ customer: shop.stripeCustomerId, return_url: `${appUrl(req)}/shop/billing` });
    res.json({ url: portal.url });
  }),
);


// ═══ Invite your stringer ═══════════════════════════════════════════════════
// The player shares a link from their own phone. 10IS never contacts the stringer.
// An invite points at a saved stringer ("My stringers") or straight at a search
// result (a Google place), so nobody has to save a shop before inviting it.

const inviteLimit = rateLimit({ windowMs: 60 * 60_000, max: 20, key: (req) => (req.user ? `inv${req.user.id}` : `inv-ip${req.ip}`) });
const firstNameOf = (u: { firstName: string | null } | undefined) => (u?.firstName?.trim() || "One of your customers").split(/\s+/)[0];

/** The text the player sends. Written as them, in their voice. */
function inviteMessage(o: { to: string | null; from: string | null; url: string }) {
  const hi = o.to ? `Hi ${o.to}` : "Hi";
  const me = o.from ? `, it's ${o.from}. I` : ". I play tennis near you and I";
  return `${hi}${me} track my racket and restrings in the 10IS app. You can take bookings from me there for free, with a queue that shows me when it's ready: ${o.url}`;
}

/** A shop already on 10IS for this Google place, if any. */
async function shopForPlace(placeId: string | null | undefined) {
  if (!placeId) return undefined;
  const [shop] = await db.select().from(shops).where(eq(shops.placeId, placeId));
  return shop;
}

/**
 * Insert an invite. Two quick taps can race to create the same (player, place) invite;
 * the unique index keeps one, and the loser just reads it back.
 */
async function insertInvite(values: typeof stringerInvites.$inferInsert) {
  try {
    const [row] = await db.insert(stringerInvites).values(values).returning();
    return row;
  } catch (err) {
    if (!values.inviterUserId || !values.placeId) throw err;
    const [row] = await db
      .select()
      .from(stringerInvites)
      .where(and(eq(stringerInvites.inviterUserId, values.inviterUserId), eq(stringerInvites.placeId, values.placeId)));
    if (!row) throw err;
    return row;
  }
}

shopsRouter.post(
  "/api/stringers/saved/:id/invite",
  requireAuth,
  inviteLimit,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const id = parseId(req.params.id);
    const [stringer] = id ? await db.select().from(savedStringers).where(and(eq(savedStringers.id, id), eq(savedStringers.userId, user.id))) : [];
    if (!stringer) return res.status(404).json({ message: "Stringer not found" });
    if (stringer.shopId) return res.status(409).json({ message: `${stringer.stringerName} already takes bookings on 10IS.` });
    let [invite] = await db.select().from(stringerInvites).where(eq(stringerInvites.savedStringerId, stringer.id));
    // Invited from the nearby list before saving: same stringer, same invite (one email when they join).
    if (!invite && stringer.stringerPlaceId) {
      [invite] = await db
        .select()
        .from(stringerInvites)
        .where(and(eq(stringerInvites.inviterUserId, user.id), eq(stringerInvites.placeId, stringer.stringerPlaceId)));
      if (invite && !invite.savedStringerId) {
        [invite] = await db.update(stringerInvites).set({ savedStringerId: stringer.id }).where(eq(stringerInvites.id, invite.id)).returning();
      }
    }
    if (!invite) {
      invite = await insertInvite({ code: newCode(), inviterUserId: user.id, savedStringerId: stringer.id, placeId: stringer.stringerPlaceId });
    }
    if (invite.acceptedAt) return res.status(409).json({ message: `${stringer.stringerName} already takes bookings on 10IS.` });
    const url = `${appUrl(req)}/shop/new?invite=${invite.code}`;
    res.json({
      code: invite.code,
      url,
      stringerName: stringer.stringerName,
      phone: stringer.phone,
      message: inviteMessage({ to: stringer.stringerName.split(/\s+/)[0], from: user.firstName?.trim() || null, url }),
    });
  }),
);

const placeInviteSchema = z.object({
  placeId: z.string().trim().min(1).max(240),
  name: z.string().trim().min(1).max(120),
  address: z.string().trim().max(240).optional().nullable(),
});

/**
 * Invite any stringer from the "near me" list, without saving them first.
 * Signed out works too: the link still opens a prefilled shop page, but there's
 * nobody to tell when they join, so the app says so.
 */
shopsRouter.post(
  "/api/stringers/invites",
  inviteLimit,
  asyncHandler(async (req, res) => {
    const data = parseBody(placeInviteSchema, req.body, res);
    if (!data) return;
    const user = await loadUser(req);
    const onTenis = await shopForPlace(data.placeId);
    if (onTenis) return res.status(409).json({ message: `${onTenis.name} already takes bookings on 10IS.`, slug: onTenis.slug });

    let invite: typeof stringerInvites.$inferSelect | undefined;
    if (user) {
      // One invite per player per stringer: re-sharing gives the same link.
      [invite] = await db
        .select()
        .from(stringerInvites)
        .where(and(eq(stringerInvites.inviterUserId, user.id), eq(stringerInvites.placeId, data.placeId)));
      if (!invite) {
        // They may have saved this stringer already; hang the invite off that so both views agree.
        const [saved] = await db
          .select()
          .from(savedStringers)
          .where(and(eq(savedStringers.userId, user.id), eq(savedStringers.stringerPlaceId, data.placeId)));
        if (saved?.shopId) {
          const [linkedShop] = await db.select({ name: shops.name, slug: shops.slug }).from(shops).where(eq(shops.id, saved.shopId));
          if (linkedShop) return res.status(409).json({ message: `${linkedShop.name} already takes bookings on 10IS.`, slug: linkedShop.slug });
        }
        if (saved) [invite] = await db.select().from(stringerInvites).where(eq(stringerInvites.savedStringerId, saved.id));
        if (!invite) {
          invite = await insertInvite({
            code: newCode(),
            inviterUserId: user.id,
            savedStringerId: saved?.id ?? null,
            placeId: data.placeId,
            placeName: data.name,
            placeAddress: data.address ?? null,
          });
        }
      }
    } else {
      [invite] = await db
        .insert(stringerInvites)
        .values({ code: newCode(), inviterUserId: null, placeId: data.placeId, placeName: data.name, placeAddress: data.address ?? null })
        .returning();
    }
    if (invite.acceptedAt) return res.status(409).json({ message: `${data.name} already takes bookings on 10IS.` });
    const url = `${appUrl(req)}/shop/new?invite=${invite.code}`;
    res.json({
      code: invite.code,
      url,
      stringerName: data.name,
      phone: null,
      tracked: !!user,
      message: inviteMessage({ to: null, from: user?.firstName?.trim() || null, url }),
    });
  }),
);

/** Stringers this player invited who have since opened a shop and the player hasn't seen yet. */
shopsRouter.get(
  "/api/invites/joined",
  requireAuth,
  asyncHandler(async (req, res) => {
    const rows = await db
      .select({ id: stringerInvites.id, shop: shops })
      .from(stringerInvites)
      .innerJoin(shops, eq(shops.id, stringerInvites.acceptedShopId))
      .where(and(eq(stringerInvites.inviterUserId, currentUser(req).id), sql`${stringerInvites.joinSeenAt} is null`))
      .orderBy(desc(stringerInvites.acceptedAt))
      .limit(5);
    res.json(rows.map((r) => ({ id: r.id, shop: { name: r.shop.name, slug: r.shop.slug, city: r.shop.city } })));
  }),
);

shopsRouter.post(
  "/api/invites/:id/seen",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    if (id) {
      await db
        .update(stringerInvites)
        .set({ joinSeenAt: new Date() })
        .where(and(eq(stringerInvites.id, id), eq(stringerInvites.inviterUserId, currentUser(req).id)));
    }
    res.json({ ok: true });
  }),
);

/** What a stringer sees when they open an invite link. Only the inviter's first name is shown. */
shopsRouter.get(
  "/api/invites/:code",
  asyncHandler(async (req, res) => {
    const code = String(req.params.code).slice(0, 40);
    const [row] = await db
      .select({ invite: stringerInvites, stringer: savedStringers })
      .from(stringerInvites)
      .leftJoin(savedStringers, eq(savedStringers.id, stringerInvites.savedStringerId))
      .where(eq(stringerInvites.code, code));
    if (!row) return res.status(404).json({ message: "This invite link isn't valid." });
    if (!row.invite.acceptedAt) await db.update(stringerInvites).set({ opens: row.invite.opens + 1 }).where(eq(stringerInvites.id, row.invite.id));
    const inviter = row.invite.inviterUserId ? (await usersByIds([row.invite.inviterUserId])).get(row.invite.inviterUserId) : undefined;
    const name = row.invite.placeName ?? row.stringer?.stringerName ?? "";
    const rawAddress = row.invite.placeAddress ?? row.stringer?.stringerAddress ?? null;
    // Google's one-line address says which country the shop is in ("…, Liverpool L1 8JQ, UK").
    const parts = parseAddress(rawAddress);
    // A ZIP-less "Portland, OR" still tells us the state; fill the city from the ZIP when only that is known.
    const zipPlace = parts.zip && isUS(parts.country) ? resolvePlace(parts.zip) : null;
    const viewer = await loadUser(req);
    res.json({
      /** The player opened their own link (to check it): the page says so instead of "X invited you". */
      mine: !!viewer && viewer.id === row.invite.inviterUserId,
      inviterFirstName: row.invite.inviterUserId ? firstNameOf(inviter) : null,
      stringerName: name,
      address: parts.street,
      city: parts.city ?? zipPlace?.city ?? null,
      zip: parts.zip,
      /** Null when the address doesn't say: the form keeps the stringer's own guess. */
      country: parts.country,
      phone: row.stringer?.phone ?? null,
      accepted: !!row.invite.acceptedAt,
    });
  }),
);

/** A stringer who already has a shop opens a customer's invite: link it to the existing shop. */
shopsRouter.post(
  "/api/shop/invites/:code/accept",
  asyncHandler(async (req, res) => {
    const shop = await requireShop(req);
    const [invite] = await db.select().from(stringerInvites).where(eq(stringerInvites.code, String(req.params.code).slice(0, 40)));
    if (!invite) return res.status(404).json({ message: "This invite link isn't valid." });
    if (invite.acceptedAt) return res.status(409).json({ message: "This invite has already been used." });
    if (invite.inviterUserId === currentUser(req).id) return res.status(400).json({ message: "That's your own invite." });
    await acceptInvite(invite.code, shop, currentUser(req).id);
    res.json({ linked: true });
  }),
);

/**
 * Is this shop really the Google listing the invite points at? Anyone can create an
 * invite to any listing, so we only believe it when the shop's name matches the
 * listing's and its ZIP is near the listing's address. Otherwise one shop could
 * claim a rival's listing (and the players who invited the rival).
 */
function shopIsPlace(shop: Shop, name: string | null | undefined, address: string | null | undefined): boolean {
  if (!name || !sameName(shop.name, name)) return false;
  const here = shopPoint(shop);
  const parts = parseAddress(address);
  if (parts.country && countryOf(parts.country) !== countryOf(shop.country)) return false;
  const there = isUS(shop.country)
    ? parts.zip ? resolvePlace(parts.zip) : null
    : parts.city ? resolvePlaceIn(parts.city, shop.country) : null;
  if (!here || !there) return false;
  return distanceMiles(here, { lat: there.latitude, lng: there.longitude }) <= 10;
}

/**
 * A stringer opened their shop from an invite (or linked an existing one).
 * The player whose link was used is always linked. When the shop verifiably is
 * the invited listing, every other player who invited that listing is linked too:
 * they all get the shop in "My stringers", a Book button and one email each.
 */
async function acceptInvite(code: string, shop: Shop, ownerUserId: number) {
  const [invite] = await db.select().from(stringerInvites).where(eq(stringerInvites.code, code));
  if (!invite || invite.acceptedAt || (invite.inviterUserId !== null && invite.inviterUserId === ownerUserId)) return;

  const [savedOfInvite] = invite.savedStringerId ? await db.select().from(savedStringers).where(eq(savedStringers.id, invite.savedStringerId)) : [];
  const placeId = invite.placeId ?? savedOfInvite?.stringerPlaceId ?? null;
  const verified =
    !!placeId &&
    shopIsPlace(shop, invite.placeName ?? savedOfInvite?.stringerName, invite.placeAddress ?? savedOfInvite?.stringerAddress) &&
    (!shop.placeId || shop.placeId === placeId) &&
    !(await shopForPlace(placeId).then((s) => s && s.id !== shop.id));
  if (verified && !shop.placeId) {
    try {
      await db.update(shops).set({ placeId }).where(eq(shops.id, shop.id));
    } catch (err) {
      // Another shop claimed it a moment ago (unique index): leave both as they are.
      console.error("[invites] place link skipped:", err);
    }
  }

  // This invite, plus (only when verified) every other open invite to the same listing.
  const others = verified
    ? await db
        .select({ invite: stringerInvites })
        .from(stringerInvites)
        .leftJoin(savedStringers, eq(savedStringers.id, stringerInvites.savedStringerId))
        .where(
          and(
            sql`${stringerInvites.acceptedAt} is null`,
            ne(stringerInvites.id, invite.id),
            sql`(${stringerInvites.placeId} = ${placeId} or ${savedStringers.stringerPlaceId} = ${placeId})`,
          ),
        )
    : [];
  const all = [invite, ...others.map((o) => o.invite)].filter((i) => i.inviterUserId !== ownerUserId);

  const emailed = new Set<number>();
  for (const inv of all) {
    const [won] = await db
      .update(stringerInvites)
      .set({ acceptedShopId: shop.id, acceptedAt: new Date() })
      .where(and(eq(stringerInvites.id, inv.id), sql`${stringerInvites.acceptedAt} is null`))
      .returning();
    if (!won || !inv.inviterUserId) continue;
    await linkSavedStringer(inv, shop, verified ? placeId : null);
    // One email per player, however many invites they sent to this stringer.
    if (emailed.has(inv.inviterUserId)) {
      await db.update(stringerInvites).set({ joinSeenAt: new Date(), joinEmailedAt: new Date() }).where(eq(stringerInvites.id, won.id));
      continue;
    }
    emailed.add(inv.inviterUserId);
    await emailInviterJoined(won, shop);
  }
}

/** Put the new shop in the inviter's "My stringers", linked for booking. */
async function linkSavedStringer(inv: typeof stringerInvites.$inferSelect, shop: Shop, placeId: string | null) {
  const userId = inv.inviterUserId!;
  if (inv.savedStringerId) {
    await db.update(savedStringers).set({ shopId: shop.id }).where(and(eq(savedStringers.id, inv.savedStringerId), eq(savedStringers.userId, userId)));
    return;
  }
  const mine = await db.select().from(savedStringers).where(eq(savedStringers.userId, userId));
  const existing = mine.find((s) => s.shopId === shop.id || (!!placeId && s.stringerPlaceId === placeId));
  if (existing) {
    if (!existing.shopId) await db.update(savedStringers).set({ shopId: shop.id }).where(eq(savedStringers.id, existing.id));
    return;
  }
  await db.insert(savedStringers).values({
    userId,
    stringerName: shop.name,
    stringerAddress: [shop.address, shop.city].filter(Boolean).join(", ") || inv.placeAddress || null,
    stringerPlaceId: placeId,
    phone: shop.phone,
    email: shop.email,
    website: shop.website,
    shopId: shop.id,
  });
}

/** Tell the player their invite worked. Never allowed to break opening the shop. */
async function emailInviterJoined(inv: typeof stringerInvites.$inferSelect, shop: Shop) {
  try {
    const send = mailer();
    if (!send || !inv.inviterUserId || inv.joinEmailedAt) return;
    const [player] = await db.select({ email: users.email, firstName: users.firstName, locale: users.locale }).from(users).where(eq(users.id, inv.inviterUserId));
    if (!player) return;
    const rendered = stringerJoined({
      firstName: player.firstName,
      appUrl: emailConfig.appUrl,
      postalAddress: emailConfig.postalAddress,
      locale: player.locale,
      shop: { name: shop.name, slug: shop.slug, city: shop.city },
    });
    await send({
      to: player.email,
      subject: rendered.subject,
      text: rendered.text,
      html: rendered.html,
      tags: [{ name: "category", value: "invite" }],
      idempotencyKey: scopedKey(`invite/${inv.id}/joined`),
    });
    await db.update(stringerInvites).set({ joinEmailedAt: new Date() }).where(eq(stringerInvites.id, inv.id));
  } catch (err) {
    console.error("[invites] join email failed:", err);
  }
}


// ═══ Walk-in customers add their racket to 10IS ═════════════════════════════
// The stringer hands the customer a private link (text, or the "ready" email).
// Opening it adds the racket and this job to the customer's own bag, so their
// restring reminder fires on time and "Book a restring" goes back to this shop.

const firstWord = (name: string) => name.trim().split(/\s+/)[0] || name;

/** When the racket came off the machine (for back-dating the bag entry). */
function strungAtOf(b: Booking): Date {
  const ready = [...b.statusLog].reverse().find((e) => e.status === "ready");
  return ready ? new Date(ready.at) : (b.updatedAt ?? b.dropOffAt);
}

/** What the stringer sees on a walk-in job: the link and a ready-to-send message. */
async function claimInfo(b: Booking, shop: Shop, req: Request) {
  if (b.source !== "walk-in" || ["cancelled", "declined"].includes(b.status)) return null;
  if (b.playerUserId) return { claimed: true as const, url: null, message: null };
  let code = b.claimCode;
  if (!code) {
    // Walk-ins logged before links existed get one the first time the job is opened.
    code = newCode();
    await db.update(bookings).set({ claimCode: code }).where(and(eq(bookings.id, b.id), sql`${bookings.claimCode} is null`));
    [{ claimCode: code }] = (await db.select({ claimCode: bookings.claimCode }).from(bookings).where(eq(bookings.id, b.id))) as Array<{ claimCode: string }>;
  }
  const url = `${appUrl(req)}/r/${code}`;
  const state = b.status === "ready" || b.status === "collected" ? "is strung and ready" : "is with us";
  return {
    claimed: false as const,
    url,
    message: `Hi ${firstWord(b.customerName)}, your ${b.racketLabel} ${state}. Add it to 10IS (free) and you'll get a reminder when the strings need changing, with one tap to book us again: ${url}\n— ${shop.name}`,
  };
}

async function bookingByClaimCode(code: string) {
  const [row] = await db
    .select({ booking: bookings, shop: shops })
    .from(bookings)
    .innerJoin(shops, eq(shops.id, bookings.shopId))
    .where(eq(bookings.claimCode, code.slice(0, 40)));
  return row;
}

const claimLimit = rateLimit({ windowMs: 60 * 60_000, max: 60, key: (req) => `claim${req.ip}` });

/** Public: what the customer sees when they open the link. First name only, no contact details. */
shopsRouter.get(
  "/api/claim/:code",
  claimLimit,
  asyncHandler(async (req, res) => {
    const row = await bookingByClaimCode(String(req.params.code));
    if (!row || ["cancelled", "declined"].includes(row.booking.status)) return res.status(404).json({ message: "This racket link isn't valid." });
    const b = row.booking;
    const user = await loadUser(req);
    const done = b.status === "ready" || b.status === "collected";
    res.json({
      firstName: firstWord(b.customerName),
      racketLabel: b.racketLabel,
      mains: b.mains,
      crosses: b.crosses,
      gauge: b.gauge,
      tensionMains: b.tensionMains,
      tensionCrosses: b.tensionCrosses,
      status: b.status,
      strungAt: done ? strungAtOf(b) : null,
      shop: { name: row.shop.name, slug: row.shop.slug, city: row.shop.city },
      claimed: !!b.playerUserId,
      mine: !!user && b.playerUserId === user.id,
      racketId: user && b.playerUserId === user.id ? b.savedRacketId : null,
      ownShop: !!user && row.shop.ownerUserId === user.id,
    });
  }),
);

/** Signed in: add the racket (and this shop's earlier jobs on it) to the customer's bag. */
shopsRouter.post(
  "/api/claim/:code",
  requireAuth,
  claimLimit,
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(
      z.object({ hoursPerWeek: z.coerce.number().min(0.5).max(40).optional().nullable(), shareHistory: z.boolean().optional() }),
      req.body,
      res,
    );
    if (!data) return;
    const row = await bookingByClaimCode(String(req.params.code));
    if (!row || ["cancelled", "declined"].includes(row.booking.status)) return res.status(404).json({ message: "This racket link isn't valid." });
    const { booking, shop } = row;
    if (booking.playerUserId === user.id) return res.json({ racketId: booking.savedRacketId });
    if (booking.playerUserId) return res.status(409).json({ message: "This racket is already in someone's 10IS bag." });
    if (shop.ownerUserId === user.id) return res.status(400).json({ message: "That's a job from your own shop. Send the link to your customer." });

    const [racket] = await db
      .insert(savedRackets)
      .values({ userId: user.id, nickname: booking.racketLabel.slice(0, 60), hoursPerWeek: data.hoursPerWeek ?? null })
      .returning();
    const link = {
      playerUserId: user.id,
      savedRacketId: racket.id,
      claimedAt: new Date(),
      shareHistory: data.shareHistory ?? true,
      customerEmail: booking.customerEmail ?? user.email,
    };
    // Only the first person to open the link gets it.
    const [won] = await db
      .update(bookings)
      .set(link)
      .where(and(eq(bookings.id, booking.id), sql`${bookings.playerUserId} is null`))
      .returning();
    if (!won) {
      await db.delete(savedRackets).where(eq(savedRackets.id, racket.id));
      return res.status(409).json({ message: "This racket is already in someone's 10IS bag." });
    }

    // Earlier walk-in jobs on the same racket for the same customer at this shop come along too.
    const digits = (p: string | null) => (p ?? "").replace(/\D/g, "");
    const earlier = (
      await db
        .select()
        .from(bookings)
        .where(
          and(
            eq(bookings.shopId, shop.id),
            eq(bookings.source, "walk-in"),
            sql`${bookings.playerUserId} is null`,
            inArray(bookings.status, ["ready", "collected"]),
            sql`lower(${bookings.racketLabel}) = lower(${booking.racketLabel})`,
            ne(bookings.id, booking.id),
          ),
        )
    ).filter(
      (o) =>
        o.customerName.trim().toLowerCase() === booking.customerName.trim().toLowerCase() ||
        (digits(o.customerPhone).length >= 7 && digits(o.customerPhone) === digits(booking.customerPhone)) ||
        (!!o.customerEmail && o.customerEmail.toLowerCase() === booking.customerEmail?.toLowerCase()),
    );
    for (const o of earlier) await db.update(bookings).set({ ...link, customerEmail: o.customerEmail ?? user.email }).where(eq(bookings.id, o.id));

    // Write the finished jobs into the bag, oldest first, so the latest one drives the reminder.
    const finished = [won, ...earlier.map((o) => ({ ...o, ...link }))]
      .filter((b) => b.status === "ready" || b.status === "collected")
      .sort((a, b) => strungAtOf(a).getTime() - strungAtOf(b).getTime());
    for (const b of finished) {
      const jobId = await writeJobToBag(b, shop, strungAtOf(b));
      if (jobId) await db.update(bookings).set({ stringJobId: jobId }).where(eq(bookings.id, b.id));
    }
    // Still on the machine: save the shop now so it's in their stringers straight away.
    if (!finished.length) {
      const [has] = await db.select({ id: savedStringers.id }).from(savedStringers).where(and(eq(savedStringers.userId, user.id), eq(savedStringers.shopId, shop.id)));
      if (!has) {
        await db.insert(savedStringers).values({
          userId: user.id,
          stringerName: shop.name,
          stringerAddress: [shop.address, shop.city].filter(Boolean).join(", ") || null,
          phone: shop.phone,
          email: shop.email,
          website: shop.website,
          shopId: shop.id,
        });
      }
    }
    res.status(201).json({ racketId: racket.id, jobs: finished.length });
  }),
);

import { Router, type Response } from "express";
import { savedStringerInputSchema } from "@shared/schema";
import { FREE_STRINGER_RESULTS } from "@shared/tiers";
import { asyncHandler, currentUser, loadUser, rateLimit, requireAuth } from "../auth";
import { storage } from "../storage";
import { parseBody, parseId } from "./util";
import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "../db";
import { savedStringers, shops, stringerInvites } from "@shared/schema";
import { recordActivity } from "../activity";
import { nearestPlaceAnywhere, placeLabelFor, resolvePlace, resolvePlaceIn, type Place } from "../geo";
import { countryName, countryOf, distanceUnitFor, isUS } from "@shared/countries";
import { localeOf, stringingQuery, t } from "../i18n";
import { DEFAULT_RADIUS_MILES, MAX_RADIUS_MILES, medianPoint, mergeNearby, shopPoint, type Point } from "../nearby";
import { publicShop, shopRatings } from "./shops";
import { searchPlaces, type PlaceResult } from "../places";
import { CITY_RADIUS_MILES, cityFacts, cityPage, listCities, worldCityPage, type CityPage } from "../seo/cities";

export const stringersRouter = Router();

export { searchPlaces } from "../places";

/** Search Google Places for stringers. Free accounts get the top few; paid see all. */
stringersRouter.get(
  "/api/stringers/search",
  rateLimit({ windowMs: 60_000, max: 30 }),
  asyncHandler(async (req, res) => {
    const { query, lat, lng } = req.query as { query?: string; lat?: string; lng?: string };
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;

    const latN = Number(lat);
    const lngN = Number(lng);
    const near = lat && lng && Number.isFinite(latN) && Number.isFinite(lngN) ? { lat: latN, lng: lngN } : null;
    const text = near ? "tennis racket stringing" : query?.trim() ? `tennis racket stringing near ${query.trim().slice(0, 120)}` : null;
    if (!text) return res.json({ results: [], total: 0, limited: false });

    // Note where people look for stringers (city/state/ZIP only; coordinates are
    // dropped here and never stored). Never allowed to break or slow the search.
    // It never saves the player's home area: that needs their say-so.
    const user = await loadUser(req);
    const captured = (async (n: number) => {
      try {
        const place = near ? nearestPlaceAnywhere(near.lat, near.lng) : resolvePlace(query);
        await recordActivity(user?.id ?? null, "stringer_search", {
          place: place ? { city: place.city, state: place.state, zip: place.zip, country: place.country } : null,
          meta: { results: n },
        });
      } catch (err) {
        console.error("[stringers] search capture failed:", err);
      }
    });

    if (!apiKey) {
      await captured(0);
      return res.status(503).json({ message: "Stringer search isn't configured yet.", results: [], total: 0 });
    }

    let all: PlaceResult[];
    try {
      all = await searchPlaces(apiKey, text, near);
    } catch (err) {
      console.error("[stringers] search failed:", err);
      await captured(0);
      return res.status(502).json({ message: "Stringer search is unavailable right now.", results: [], total: 0 });
    }
    await captured(all.length);

    const unlimited = !!req.entitlements?.allStringers;
    const results = unlimited ? all : all.slice(0, FREE_STRINGER_RESULTS);
    res.json({ results, total: all.length, limited: !unlimited && all.length > results.length, signedIn: !!user });
  }),
);

// ─── Near me: one list of every stringer, nearest first ─────────────────────

const nearbyQuery = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  q: z.string().trim().max(120).optional(),
  home: z.enum(["1"]).optional(),
  radius: z.coerce.number().min(1).max(MAX_RADIUS_MILES).optional(),
  /** Which country a typed place is in. Left out = the player's country, or the US. */
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
});

/**
 * 10IS shops and every other stringer nearby, merged and sorted by distance.
 * Where "here" is comes from the browser (lat/lng, used once and never stored),
 * a typed ZIP or city, or the player's saved home area.
 */
stringersRouter.get(
  "/api/stringers/nearby",
  rateLimit({ windowMs: 60_000, max: 30 }),
  asyncHandler(async (req, res) => {
    const parsed = nearbyQuery.safeParse(req.query);
    if (!parsed.success) return res.status(400).json({ message: "That location doesn't look right." });
    const { lat, lng, q, home } = parsed.data;
    const radiusMiles = parsed.data.radius ?? DEFAULT_RADIUS_MILES;
    const user = await loadUser(req);
    const apiKey = process.env.GOOGLE_MAPS_API_KEY;
    const locale = localeOf(req);
    // The US unless the player says otherwise: every search from before 10IS went worldwide behaves as it did.
    let country = countryOf(parsed.data.country ?? user?.country);
    const placeLabel = (p: Place) => placeLabelFor(p, locale);

    // ── Where is "here"?
    let origin: Point | null = null;
    let place: Place | null = null;
    let source: "gps" | "search" | "home";
    let label: string;
    if (lat !== undefined && lng !== undefined) {
      source = "gps";
      origin = { lat, lng };
      place = nearestPlaceAnywhere(lat, lng);
      if (place?.country) country = place.country;
      label = place ? placeLabel(place) : t(locale, "yourLocation");
    } else if (home) {
      source = "home";
      if (!user?.homeCity && !user?.homeZip) return res.status(400).json({ message: t(locale, "noHome") });
      country = countryOf(user.country);
      place = isUS(country)
        ? resolvePlace(user.homeZip ?? `${user.homeCity}, ${user.homeState ?? ""}`)
        : resolvePlaceIn([user.homeZip, user.homeCity].filter(Boolean).join(" "), country);
      if (!place) return res.status(400).json({ message: t(locale, "homeUnplaceable") });
      origin = { lat: place.latitude, lng: place.longitude };
      label = user.homeZip && !user.homeCity ? user.homeZip : placeLabel(place);
    } else if (q && q.length >= 2) {
      source = "search";
      place = resolvePlaceIn(q, country);
      if (place) origin = { lat: place.latitude, lng: place.longitude };
      label = place
        ? isUS(country)
          ? /\b\d{5}\b/.test(q) ? `${place.city}, ${place.state} ${place.zip}` : placeLabel(place)
          : place.zip ? `${place.zip} ${placeLabel(place)}` : placeLabel(place)
        : q;
    } else {
      return res.status(400).json({ message: t(locale, isUS(country) ? "needPlaceUS" : "needPlace") });
    }
    const where = countryName(country, "en");
    const query = stringingQuery(country);
    // Outside the US, Google returns names and addresses in the player's language, ranked for their country.
    const placesOpts = isUS(country) ? {} : { language: locale, region: country };

    // ── Google: every stringer, not just the ones on 10IS.
    let placesStatus: "ok" | "off" | "error" = apiKey ? "ok" : "off";
    let googlePlaces: PlaceResult[] = [];
    if (apiKey) {
      try {
        googlePlaces = origin
          ? await searchPlaces(apiKey, query, origin, radiusMiles * 1609, placesOpts)
          : await searchPlaces(apiKey, isUS(country) ? `${query} near ${q}` : `${query} ${q}, ${where}`, null, 25000, placesOpts);
      } catch (err) {
        console.error("[stringers] nearby search failed:", err);
        placesStatus = "error";
      }
    }
    // A typed place outside our ZIP data (or misspelt): use the middle of what Google found.
    if (!origin) {
      origin = medianPoint(googlePlaces.flatMap((p) => (p.geometry ? [p.geometry.location] : [])));
      if (!origin) {
        const message = isUS(country) ? t(locale, "searchNotFoundUS", { q: q ?? "" }) : t(locale, "searchNotFound", { q: q ?? "", country: countryName(country, locale) });
        return res.status(404).json({ message, field: "q" });
      }
    }

    // Hidden shops (admin switch) never reach the list; mergeNearby drops them too.
    const all = await db.select().from(shops).where(eq(shops.listed, true));
    const merged = mergeNearby({
      origin,
      shops: all.map((s) => ({ shop: s, point: shopPoint(s) })),
      places: googlePlaces,
      radiusMiles,
      freeLimit: req.entitlements?.allStringers ? null : FREE_STRINGER_RESULTS,
    });

    // ── What this player already has: saved stringers, invites sent.
    const savedPlaceIds = new Set<string>();
    const savedShopIds = new Set<number>();
    const invitedPlaceIds = new Set<string>();
    if (user) {
      const [mine, invites] = await Promise.all([
        db.select({ placeId: savedStringers.stringerPlaceId, shopId: savedStringers.shopId, inviteId: stringerInvites.id })
          .from(savedStringers)
          .leftJoin(stringerInvites, eq(stringerInvites.savedStringerId, savedStringers.id))
          .where(eq(savedStringers.userId, user.id)),
        db.select({ placeId: stringerInvites.placeId })
          .from(stringerInvites)
          .where(and(eq(stringerInvites.inviterUserId, user.id), isNotNull(stringerInvites.placeId))),
      ]);
      for (const m of mine) {
        if (m.placeId) savedPlaceIds.add(m.placeId);
        if (m.shopId) savedShopIds.add(m.shopId);
        if (m.placeId && m.inviteId) invitedPlaceIds.add(m.placeId);
      }
      for (const i of invites) if (i.placeId) invitedPlaceIds.add(i.placeId);
    }

    const shopIds = merged.items.flatMap((it) => (it.kind === "shop" ? [it.shop.id] : []));
    const ratings = await shopRatings(shopIds);
    const results = merged.items.map((it) =>
      it.kind === "shop"
        ? {
            kind: "shop" as const,
            key: it.key,
            distanceMiles: it.distanceMiles,
            saved: savedShopIds.has(it.shop.id),
            shop: publicShop(it.shop, { rating: ratings.get(it.shop.id) ?? { avg: null, count: 0, jobs: 0 } }),
          }
        : {
            kind: "place" as const,
            key: it.key,
            distanceMiles: it.distanceMiles,
            saved: savedPlaceIds.has(it.place.place_id),
            invited: invitedPlaceIds.has(it.place.place_id),
            place: {
              name: it.place.name,
              address: it.place.address,
              placeId: it.place.place_id,
              rating: it.place.rating ?? null,
              ratingCount: it.place.ratingCount ?? null,
              openNow: it.place.openNow ?? null,
            },
          },
    );

    // City-level only, for the command centre. The coordinates are dropped here.
    // Unlike the old search, this never sets the player's home area: that needs their say-so.
    await recordActivity(user?.id ?? null, "stringer_search", {
      place: place ? { city: place.city, state: place.state, zip: place.zip, country: place.country ?? country } : null,
      meta: { results: merged.total, source },
    });

    res.json({
      origin: {
        label,
        source,
        // What to save as the home area if the player says yes. Only a place we could resolve.
        saveAs:
          place && source !== "home"
            ? isUS(country)
              ? source === "search" && /\b\d{5}\b/.test(q ?? "") ? place.zip : placeLabel(place)
              : place.zip ? `${place.zip} ${place.city}` : place.city
            : null,
        /** The country the search ran in, and how it measures distance. */
        country,
        unit: distanceUnitFor(country),
      },
      radiusMiles,
      results,
      total: merged.total,
      hidden: merged.hidden,
      limited: merged.hidden > 0,
      places: placesStatus,
      signedIn: !!user,
    });
  }),
);

// ─── Stringers by city (public pages that search engines index) ──────────────

/** Cities with a 10IS shop in them. */
stringersRouter.get(
  "/api/stringers/cities",
  asyncHandler(async (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json(await listCities());
  }),
);

async function sendCity(c: CityPage | null, res: Response) {
  if (!c) return res.status(404).json({ message: "We couldn't find that city." });
  const ratings = await shopRatings(c.shops.map((x) => x.shop.id));
  res.json({
    city: c.city,
    state: c.state,
    stateName: c.stateName,
    country: c.country,
    path: c.path,
    radiusMiles: CITY_RADIUS_MILES,
    facts: cityFacts(c.shops),
    nearby: c.nearby,
    shops: c.shops.map((x) => ({
      distanceMiles: x.distanceMiles,
      shop: publicShop(x.shop, { rating: ratings.get(x.shop.id) ?? { avg: null, count: 0, jobs: 0 } }),
    })),
  });
}

/** One US city: its 10IS shops nearest first (never by plan), the facts behind its FAQ, nearby cities. */
stringersRouter.get(
  "/api/stringers/city/:state/:city",
  asyncHandler(async (req, res) => {
    await sendCity(await cityPage(String(req.params.state), String(req.params.city).toLowerCase()), res);
  }),
);

/** The same for a city outside the US: /api/stringers/world/gb/liverpool. */
stringersRouter.get(
  "/api/stringers/world/:country/:city",
  asyncHandler(async (req, res) => {
    await sendCity(await worldCityPage(String(req.params.country), String(req.params.city).toLowerCase()), res);
  }),
);

// ─── My stringers ───────────────────────────────────────────────────────────

stringersRouter.use("/api/stringers/saved", requireAuth);

stringersRouter.get(
  "/api/stringers/saved",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const [list, jobs] = await Promise.all([storage.getSavedStringers(user.id), storage.getStringJobsForUser(user.id)]);
    const usage = new Map<number, { count: number; last: Date | null }>();
    for (const j of jobs) {
      if (!j.stringerId) continue;
      const u = usage.get(j.stringerId) ?? { count: 0, last: null };
      u.count++;
      if (!u.last || j.strungAt > u.last) u.last = j.strungAt;
      usage.set(j.stringerId, u);
    }
    // Stringers who are on 10IS can be booked in-app; the card needs their shop address.
    const shopIds = [...new Set(list.map((s) => s.shopId).filter((x): x is number => !!x))];
    // A hidden shop has no public page to link to; the saved stringer and its history stay.
    const linked = shopIds.length
      ? await db.select({ id: shops.id, slug: shops.slug }).from(shops).where(and(inArray(shops.id, shopIds), eq(shops.listed, true)))
      : [];
    const slugById = new Map(linked.map((s) => [s.id, s.slug]));
    const ids = list.map((s) => s.id);
    const invites = ids.length
      ? await db.select({ savedStringerId: stringerInvites.savedStringerId, placeId: stringerInvites.placeId }).from(stringerInvites).where(eq(stringerInvites.inviterUserId, user.id))
      : [];
    const invitedIds = new Set(invites.map((i) => i.savedStringerId).filter(Boolean));
    const invitedPlaces = new Set(invites.map((i) => i.placeId).filter(Boolean));
    res.json(
      list.map((s) => ({
        ...s,
        invited: invitedIds.has(s.id) || (!!s.stringerPlaceId && invitedPlaces.has(s.stringerPlaceId)),
        shopSlug: s.shopId ? slugById.get(s.shopId) ?? null : null,
        jobCount: usage.get(s.id)?.count ?? 0,
        lastJobAt: usage.get(s.id)?.last ?? null,
      })),
    );
  }),
);

stringersRouter.post(
  "/api/stringers/saved",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(savedStringerInputSchema, req.body, res);
    if (!data) return;
    if (data.stringerPlaceId) {
      const existing = (await storage.getSavedStringers(user.id)).find((s) => s.stringerPlaceId === data.stringerPlaceId);
      if (existing) return res.status(200).json({ ...existing, alreadySaved: true });
    }
    const stringer = await storage.createSavedStringer(user.id, data);
    res.status(201).json(stringer);
  }),
);

stringersRouter.patch(
  "/api/stringers/saved/:id",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const id = parseId(req.params.id);
    const data = parseBody(savedStringerInputSchema.partial(), req.body, res);
    if (!data) return;
    const updated = id ? await storage.updateSavedStringer(id, user.id, data) : undefined;
    if (!updated) return res.status(404).json({ message: "Stringer not found" });
    res.json(updated);
  }),
);

stringersRouter.delete(
  "/api/stringers/saved/:id",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const id = parseId(req.params.id);
    if (id) await storage.deleteSavedStringer(id, user.id);
    res.json({ success: true });
  }),
);

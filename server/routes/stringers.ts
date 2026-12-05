import { Router } from "express";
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
import { nearestPlace, resolvePlace, type Place } from "../geo";
import { DEFAULT_RADIUS_MILES, MAX_RADIUS_MILES, medianPoint, mergeNearby, shopPoint, type Point } from "../nearby";
import { publicShop, shopRatings } from "./shops";
import { CITY_RADIUS_MILES, cityFacts, cityPage, listCities } from "../seo/cities";

export const stringersRouter = Router();

interface PlaceResult {
  name: string;
  address: string;
  place_id: string;
  geometry?: { location: { lat: number; lng: number } };
  types: string[];
  rating?: number;
  ratingCount?: number;
  openNow?: boolean;
}

class PlacesNotEnabled extends Error {}

/**
 * Places API (New) — the only Places API Google lets new projects enable.
 * https://developers.google.com/maps/documentation/places/web-service/text-search
 */
async function searchPlacesNew(apiKey: string, text: string, near: { lat: number; lng: number } | null, radius = 25000): Promise<PlaceResult[]> {
  const r = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.formattedAddress,places.location,places.types,places.rating,places.userRatingCount,places.currentOpeningHours.openNow",
    },
    body: JSON.stringify({
      textQuery: text,
      pageSize: 20,
      ...(near ? { locationBias: { circle: { center: { latitude: near.lat, longitude: near.lng }, radius } } } : {}),
    }),
  });
  const data: any = await r.json().catch(() => ({}));
  if (r.status === 403 || data?.error?.status === "PERMISSION_DENIED") throw new PlacesNotEnabled(data?.error?.message ?? "403");
  if (!r.ok) throw new Error(`Places (New) ${r.status}: ${data?.error?.message ?? ""}`);
  return (data.places ?? []).map((p: any) => ({
    name: p.displayName?.text ?? "Stringer",
    address: p.formattedAddress ?? "",
    place_id: p.id,
    geometry: p.location ? { location: { lat: p.location.latitude, lng: p.location.longitude } } : undefined,
    types: p.types ?? [],
    rating: p.rating,
    ratingCount: p.userRatingCount,
    openNow: p.currentOpeningHours?.openNow,
  }));
}

/** Legacy Places Text Search — still used by keys created before Google retired it for new projects. */
async function searchPlacesLegacy(apiKey: string, text: string, near: { lat: number; lng: number } | null, radius = 25000): Promise<PlaceResult[]> {
  const params = new URLSearchParams({ key: apiKey, query: text });
  if (near) {
    params.set("location", `${near.lat},${near.lng}`);
    params.set("radius", String(radius));
  }
  const r = await fetch(`https://maps.googleapis.com/maps/api/place/textsearch/json?${params}`);
  if (!r.ok || !(r.headers.get("content-type") ?? "").includes("json")) throw new Error(`Places ${r.status}`);
  const data: any = await r.json();
  if (data.status !== "OK" && data.status !== "ZERO_RESULTS") throw new Error(`Places ${data.status}: ${data.error_message ?? ""}`);
  return (data.results ?? []).map((p: any) => ({
    name: p.name,
    address: p.formatted_address ?? "",
    place_id: p.place_id,
    geometry: p.geometry?.location ? { location: p.geometry.location } : undefined,
    types: p.types ?? [],
    rating: p.rating,
    ratingCount: p.user_ratings_total,
    openNow: p.opening_hours?.open_now,
  }));
}

/** Try Places API (New); if this key's project only has the legacy API enabled, fall back to it. */
export async function searchPlaces(apiKey: string, text: string, near: { lat: number; lng: number } | null, radiusMeters = 25000) {
  // Google caps a location bias at 50 km.
  const radius = Math.min(50000, Math.max(1000, Math.round(radiusMeters)));
  try {
    return await searchPlacesNew(apiKey, text, near, radius);
  } catch (err) {
    if (!(err instanceof PlacesNotEnabled)) throw err;
    return searchPlacesLegacy(apiKey, text, near, radius);
  }
}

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
        const place = near ? nearestPlace(near.lat, near.lng) : resolvePlace(query);
        await recordActivity(user?.id ?? null, "stringer_search", {
          place: place ? { city: place.city, state: place.state, zip: place.zip } : null,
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
});

const placeLabel = (p: Pick<Place, "city" | "state">) => `${p.city}, ${p.state}`;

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

    // ── Where is "here"?
    let origin: Point | null = null;
    let place: Place | null = null;
    let source: "gps" | "search" | "home";
    let label: string;
    if (lat !== undefined && lng !== undefined) {
      source = "gps";
      origin = { lat, lng };
      place = nearestPlace(lat, lng);
      label = place ? placeLabel(place) : "your location";
    } else if (home) {
      source = "home";
      if (!user?.homeCity && !user?.homeZip) return res.status(400).json({ message: "You haven't saved a home area yet." });
      place = resolvePlace(user.homeZip ?? `${user.homeCity}, ${user.homeState ?? ""}`);
      if (!place) return res.status(400).json({ message: "We couldn't place your home area. Update it in Account." });
      origin = { lat: place.latitude, lng: place.longitude };
      label = user.homeZip && !user.homeCity ? user.homeZip : placeLabel(place);
    } else if (q && q.length >= 2) {
      source = "search";
      place = resolvePlace(q);
      if (place) origin = { lat: place.latitude, lng: place.longitude };
      label = place ? (/\b\d{5}\b/.test(q) ? `${place.city}, ${place.state} ${place.zip}` : placeLabel(place)) : q;
    } else {
      return res.status(400).json({ message: "Share your location or type a ZIP code or city." });
    }

    // ── Google: every stringer, not just the ones on 10IS.
    let placesStatus: "ok" | "off" | "error" = apiKey ? "ok" : "off";
    let googlePlaces: PlaceResult[] = [];
    if (apiKey) {
      try {
        googlePlaces = origin
          ? await searchPlaces(apiKey, "tennis racket stringing", origin, radiusMiles * 1609)
          : await searchPlaces(apiKey, `tennis racket stringing near ${q}`, null);
      } catch (err) {
        console.error("[stringers] nearby search failed:", err);
        placesStatus = "error";
      }
    }
    // A typed place outside our ZIP data (or misspelt): use the middle of what Google found.
    if (!origin) {
      origin = medianPoint(googlePlaces.flatMap((p) => (p.geometry ? [p.geometry.location] : [])));
      if (!origin) {
        return res.status(404).json({ message: `We couldn't find “${q}”. Try a 5-digit ZIP code or “City, ST”.`, field: "q" });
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
      place: place ? { city: place.city, state: place.state, zip: place.zip } : null,
      meta: { results: merged.total, source },
    });

    res.json({
      origin: {
        label,
        source,
        // What to save as the home area if the player says yes. Only a place we could resolve.
        saveAs: place && source !== "home" ? (source === "search" && /\b\d{5}\b/.test(q ?? "") ? place.zip : placeLabel(place)) : null,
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

/** One city: its 10IS shops nearest first (never by plan), the facts behind its FAQ, nearby cities. */
stringersRouter.get(
  "/api/stringers/city/:state/:city",
  asyncHandler(async (req, res) => {
    const c = await cityPage(String(req.params.state), String(req.params.city).toLowerCase());
    if (!c) return res.status(404).json({ message: "We couldn't find that city." });
    const ratings = await shopRatings(c.shops.map((x) => x.shop.id));
    res.json({
      city: c.city,
      state: c.state,
      stateName: c.stateName,
      path: c.path,
      radiusMiles: CITY_RADIUS_MILES,
      facts: cityFacts(c.shops),
      nearby: c.nearby,
      shops: c.shops.map((x) => ({
        distanceMiles: x.distanceMiles,
        shop: publicShop(x.shop, { rating: ratings.get(x.shop.id) ?? { avg: null, count: 0, jobs: 0 } }),
      })),
    });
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

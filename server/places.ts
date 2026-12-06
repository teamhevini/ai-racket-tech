/**
 * Google Places: every stringer Google knows about, and (outside the US, where our
 * offline data has towns but not postcodes) turning a shop's postcode into a point.
 * Only business searches and postcodes are sent; never a person's coordinates
 * unless they tapped "use my location" for that one search.
 */

export interface PlacesOptions {
  /** Language for names and addresses ("de"), so results read naturally. */
  language?: string;
  /** Country to favour ("GB"): Google ranks local results first. */
  region?: string;
  pageSize?: number;
}

export interface PlaceResult {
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
async function searchPlacesNew(apiKey: string, text: string, near: { lat: number; lng: number } | null, radius = 25000, opts: PlacesOptions = {}): Promise<PlaceResult[]> {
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
      pageSize: opts.pageSize ?? 20,
      ...(opts.language ? { languageCode: opts.language } : {}),
      ...(opts.region ? { regionCode: opts.region.toLowerCase() } : {}),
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
async function searchPlacesLegacy(apiKey: string, text: string, near: { lat: number; lng: number } | null, radius = 25000, opts: PlacesOptions = {}): Promise<PlaceResult[]> {
  const params = new URLSearchParams({ key: apiKey, query: text });
  if (opts.language) params.set("language", opts.language);
  if (opts.region) params.set("region", opts.region.toLowerCase());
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
export async function searchPlaces(apiKey: string, text: string, near: { lat: number; lng: number } | null, radiusMeters = 25000, opts: PlacesOptions = {}) {
  // Google caps a location bias at 50 km.
  const radius = Math.min(50000, Math.max(1000, Math.round(radiusMeters)));
  try {
    return await searchPlacesNew(apiKey, text, near, radius, opts);
  } catch (err) {
    if (!(err instanceof PlacesNotEnabled)) throw err;
    return searchPlacesLegacy(apiKey, text, near, radius, opts);
  }
}

/**
 * A town centre or postcode as a point, via Places text search (the API this key
 * already has; no Geocoding API needed). Cached in memory. Rounded to 3 decimals
 * (about 100 m): enough to sort shops by distance, no more.
 */
const geoCache = new Map<string, { lat: number; lng: number } | null>();
export async function geocodeWithPlaces(text: string, country: string, countryLabel: string): Promise<{ lat: number; lng: number } | null> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY;
  if (!apiKey || !text.trim()) return null;
  const key = `${country}|${text.trim().toLowerCase()}`;
  if (geoCache.has(key)) return geoCache.get(key)!;
  let out: { lat: number; lng: number } | null = null;
  try {
    const [hit] = await searchPlaces(apiKey, `${text.trim()}, ${countryLabel}`, null, 25000, { region: country, pageSize: 1 });
    const loc = hit?.geometry?.location;
    if (loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng)) out = { lat: Math.round(loc.lat * 1000) / 1000, lng: Math.round(loc.lng * 1000) / 1000 };
  } catch (err) {
    console.error("[places] geocode failed:", err);
    return null; // not cached: try again next time
  }
  if (geoCache.size > 2000) geoCache.clear();
  geoCache.set(key, out);
  return out;
}

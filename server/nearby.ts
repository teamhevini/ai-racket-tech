import type { Shop } from "@shared/schema";
import { isUS } from "@shared/countries";
import { resolvePlace, resolvePlaceIn } from "./geo";

/**
 * "Stringers near me": 10IS shops and every other stringer Google knows about,
 * in one list, nearest first.
 *
 * The order is distance and nothing else. A shop's plan never moves it: paying
 * doesn't buy rank (see /how-we-rank). Ties break on name so the list is stable.
 */

export interface Point {
  lat: number;
  lng: number;
}

export interface NearbyPlaceInput {
  name: string;
  address: string;
  place_id: string;
  geometry?: { location: { lat: number; lng: number } };
  rating?: number;
  ratingCount?: number;
  openNow?: boolean;
}

export type NearbyItem<S> =
  | { kind: "shop"; key: string; distanceMiles: number; shop: S }
  | { kind: "place"; key: string; distanceMiles: number | null; place: NearbyPlaceInput };

export const DEFAULT_RADIUS_MILES = 30;
export const MAX_RADIUS_MILES = 100;

const EARTH_MILES = 3958.8;

/** Great-circle distance in miles. */
export function distanceMiles(a: Point, b: Point): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Where a 10IS shop is. In the US: from its ZIP (or city and state) via the offline ZIP data.
 * A ZIP centroid is close enough to rank by; we never ask shops for coordinates.
 */
export function shopPoint(s: Pick<Shop, "zip" | "city" | "state"> & Partial<Pick<Shop, "country" | "lat" | "lng">>): Point | null {
  if (!isUS(s.country)) {
    // Outside the US: the point worked out when the shop saved its address, else its town centre.
    // Never the US ZIP data, so a shop in Liverpool, England can't land in Liverpool, NY.
    if (s.lat != null && s.lng != null) return { lat: s.lat, lng: s.lng };
    const town = s.city ? resolvePlaceIn(s.city, s.country) : null;
    return town ? { lat: town.latitude, lng: town.longitude } : null;
  }
  const place = (s.zip && resolvePlace(s.zip)) || (s.city ? resolvePlace(s.state ? `${s.city}, ${s.state}` : s.city) : null);
  return place ? { lat: place.latitude, lng: place.longitude } : null;
}

/** "Baseline Stringing LLC" and "baseline stringing" are the same shop. */
export function sameName(a: string, b: string): boolean {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .replace(/&/g, " and ")
      .replace(/\b(llc|inc|co|ltd|the)\b/g, " ")
      .replace(/[^a-z0-9]+/g, "");
  const x = norm(a);
  const y = norm(b);
  return x.length > 2 && x === y;
}

/** The middle of a set of results, used as "here" when a typed place isn't in our ZIP data. */
export function medianPoint(points: Point[]): Point | null {
  if (!points.length) return null;
  const mid = (xs: number[]) => {
    const s = [...xs].sort((a, b) => a - b);
    const i = Math.floor(s.length / 2);
    return s.length % 2 ? s[i] : (s[i - 1] + s[i]) / 2;
  };
  return { lat: mid(points.map((p) => p.lat)), lng: mid(points.map((p) => p.lng)) };
}

/**
 * Merge 10IS shops and Google results into one list, nearest first.
 *
 * - A Google result that is a 10IS shop (same place id, or same name within 3
 *   miles) shows once, as the shop, so the player gets a Book button.
 * - Everything beyond the radius is dropped; shops we can't place are left out.
 * - `freeLimit` caps the stringers that aren't on 10IS (the player's plan, never
 *   the shop's). Shops on 10IS always show, so a free player can always book.
 * - A shop an admin has hidden (`listed: false`) never shows.
 */
export function mergeNearby<S extends { id: number; name: string; placeId?: string | null; listed?: boolean }>(opts: {
  origin: Point | null;
  shops: Array<{ shop: S; point: Point | null }>;
  places: NearbyPlaceInput[];
  radiusMiles: number;
  freeLimit?: number | null;
}): { items: NearbyItem<S>[]; total: number; hidden: number } {
  const { origin, radiusMiles } = opts;
  // Every shop we can place, so a shop whose ZIP sits just outside the radius still absorbs its own Google listing.
  const placeable = opts.shops
    .filter((s): s is { shop: S; point: Point } => !!s.point && s.shop.listed !== false)
    .map((s) => ({ ...s, d: origin ? distanceMiles(origin, s.point) : Infinity }));

  // A shop's own Google listing pins it more exactly than its ZIP does.
  const pinned = new Map<number, number>();
  const placeItems: NearbyItem<S>[] = [];
  const seen = new Set<string>();
  for (const p of opts.places) {
    if (!p.place_id || seen.has(p.place_id)) continue;
    seen.add(p.place_id);
    const loc = p.geometry?.location;
    const pt = loc && Number.isFinite(loc.lat) && Number.isFinite(loc.lng) ? { lat: loc.lat, lng: loc.lng } : null;
    const d = origin && pt ? distanceMiles(origin, pt) : null;
    if (d !== null && d > radiusMiles) continue;
    // Linked by place id (set only when a shop verifiably opened from that listing): use Google's exact pin.
    const linked = placeable.find((s) => !!s.shop.placeId && s.shop.placeId === p.place_id);
    if (linked) {
      if (d !== null && !pinned.has(linked.shop.id)) pinned.set(linked.shop.id, d);
      continue;
    }
    // Same name very close by: the same shop, shown once. Its distance stays its own (by ZIP), so taking
    // another stringer's name can hide nothing far away and never moves a shop up the list.
    if (pt && placeable.some((s) => sameName(s.shop.name, p.name) && distanceMiles(pt, s.point) < 3)) continue;
    placeItems.push({ kind: "place", key: `place:${p.place_id}`, distanceMiles: d === null ? null : round(d), place: p });
  }
  const shops = placeable
    .map((s) => ({ ...s, d: pinned.get(s.shop.id) ?? s.d }))
    .filter((s) => s.d <= radiusMiles);
  const items: NearbyItem<S>[] = [
    ...shops.map((s) => ({ kind: "shop" as const, key: `shop:${s.shop.id}`, distanceMiles: round(s.d), shop: s.shop })),
    ...placeItems,
  ];

  // Nearest first; results we can't place go last in the order Google gave them.
  const order = new Map(items.map((it, i) => [it.key, i]));
  items.sort((a, b) => {
    const da = a.distanceMiles ?? Infinity;
    const db = b.distanceMiles ?? Infinity;
    if (da !== db) return da - db;
    if (da === Infinity) return order.get(a.key)! - order.get(b.key)!;
    return nameOf(a).localeCompare(nameOf(b));
  });

  const total = items.length;
  if (opts.freeLimit == null) return { items, total, hidden: 0 };
  let places = 0;
  const kept = items.filter((it) => it.kind === "shop" || ++places <= opts.freeLimit!);
  return { items: kept, total, hidden: total - kept.length };
}

const round = (d: number) => Math.round(d * 10) / 10;
const nameOf = (it: NearbyItem<{ name: string }>) => (it.kind === "shop" ? it.shop.name : it.place.name);

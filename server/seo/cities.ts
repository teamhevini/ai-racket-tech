import { db } from "../db";
import { shops, type Shop } from "@shared/schema";
import { cityPath, slugify } from "@shared/seo-paths";
import { US_STATES, lookupCity, resolvePlace } from "../geo";
import { distanceMiles, shopPoint, type Point } from "../nearby";

/**
 * City pages ("Tennis racket stringing in Portland, OR").
 *
 * A city gets an indexable page only when real 10IS shops are near it, so every
 * page lists actual places to book, with their own prices and turnaround. A city
 * with none still renders (useful to the person who typed the URL) but is
 * noindex and left out of the sitemap: no thin "doorway" pages.
 *
 * Shops are listed by distance only. A shop's plan never changes the order.
 */

export const CITY_RADIUS_MILES = 30;
const NEARBY_CITY_MILES = 120;

export interface CityShop {
  shop: Shop;
  distanceMiles: number;
}

export interface CityPage {
  city: string;
  state: string;
  stateName: string;
  path: string;
  point: Point;
  shops: CityShop[];
  indexable: boolean;
  nearby: Array<{ city: string; state: string; path: string; shops: number; distanceMiles: number }>;
}

interface Placed {
  shop: Shop;
  point: Point;
  city: string;
  state: string;
}

/**
 * Real, placeable, listed shops (never demo listings or ones an admin hid), each with the US city it sits in.
 * Cached briefly: every city page, the sitemap and the finder read it, and anyone
 * can request any number of city URLs. A new shop shows up within a minute.
 */
let cache: { at: number; list: Promise<Placed[]> } | null = null;
const CACHE_MS = 60_000;
export function clearCityCache() {
  cache = null;
}
async function placedShops(): Promise<Placed[]> {
  if (process.env.NODE_ENV !== "test" && cache && Date.now() - cache.at < CACHE_MS) return cache.list;
  const list = loadPlacedShops();
  cache = { at: Date.now(), list };
  list.catch(() => (cache = null));
  return list;
}

async function loadPlacedShops(): Promise<Placed[]> {
  const rows = await db.select().from(shops);
  const out: Placed[] = [];
  for (const s of rows) {
    if (s.isDemo || !s.listed) continue;
    const point = shopPoint(s);
    if (!point) continue;
    const place = (s.zip && resolvePlace(s.zip)) || (s.city ? resolvePlace(s.state ? `${s.city}, ${s.state}` : s.city) : null);
    if (!place) continue;
    // A shop that typed its city keeps that name (people search "Brooklyn", not the ZIP's post-office name).
    const city = s.city?.trim() && lookupCity(s.city.trim(), place.state) ? titleCase(s.city.trim()) : place.city;
    out.push({ shop: s, point, city, state: place.state });
  }
  return out;
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b([a-z])/g, (m) => m.toUpperCase());

function byDistance(from: Point, list: Placed[], radius: number): CityShop[] {
  return list
    .map((p) => ({ shop: p.shop, distanceMiles: Math.round(distanceMiles(from, p.point) * 10) / 10 }))
    .filter((x) => x.distanceMiles <= radius)
    .sort((a, b) => a.distanceMiles - b.distanceMiles || a.shop.name.localeCompare(b.shop.name));
}

/** Every city with a 10IS shop in it: the indexable city pages. */
export async function listCities(given?: Placed[]): Promise<Array<{ city: string; state: string; path: string; shops: number }>> {
  const placed = given ?? (await placedShops());
  const map = new Map<string, { city: string; state: string; path: string; shops: number }>();
  for (const p of placed) {
    const path = cityPath(p);
    const hit = map.get(path);
    if (hit) hit.shops++;
    else map.set(path, { city: p.city, state: p.state, path, shops: 1 });
  }
  return [...map.values()].sort((a, b) => a.state.localeCompare(b.state) || a.city.localeCompare(b.city));
}

/** One city page from "/stringers/:state/:city". Null when the place doesn't exist. */
export async function cityPage(stateParam: string, citySlug: string): Promise<CityPage | null> {
  const state = stateParam.toUpperCase();
  if (!US_STATES[state] || !/^[a-z0-9-]{1,80}$/.test(citySlug)) return null;
  const placed = await placedShops();
  // Prefer the exact spelling a shop uses for its city; fall back to the ZIP data.
  const known = placed.find((p) => p.state === state && slugify(p.city) === citySlug);
  const name = known?.city ?? citySlug.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  const place = lookupCity(name, state);
  if (!place) return null;
  const point = { lat: place.latitude, lng: place.longitude };
  const list = byDistance(point, placed, CITY_RADIUS_MILES);
  const cities = await listCities(placed);
  const nearby = cities
    .filter((c) => !(c.state === state && slugify(c.city) === citySlug))
    .map((c) => {
      const p = lookupCity(c.city, c.state);
      return p ? { ...c, distanceMiles: Math.round(distanceMiles(point, { lat: p.latitude, lng: p.longitude })) } : null;
    })
    .filter((c): c is NonNullable<typeof c> => !!c && c.distanceMiles <= NEARBY_CITY_MILES)
    .sort((a, b) => a.distanceMiles - b.distanceMiles)
    .slice(0, 8);
  return {
    city: name,
    state,
    stateName: US_STATES[state],
    path: cityPath({ city: name, state }),
    point,
    shops: list,
    // Only cities a 10IS shop is actually in. A suburb that merely has one nearby is not its own page
    // (no near-identical "doorway" pages); it still renders for the person who typed it, as noindex.
    indexable: list.length > 0 && cities.some((x) => x.path === cityPath({ city: name, state })),
    nearby,
  };
}

/** Facts for the page's FAQ, from the shops' own prices and turnaround. Nothing invented. */
export function cityFacts(list: CityShop[]) {
  const live = list.filter((x) => x.shop.acceptingBookings);
  const prices = live.map((x) => x.shop.labourCents).filter((c) => c > 0);
  const turn = live.map((x) => x.shop.turnaroundHours);
  return {
    shops: list.length,
    booking: live.length,
    minLabourCents: prices.length ? Math.min(...prices) : null,
    maxLabourCents: prices.length ? Math.max(...prices) : null,
    fastestHours: turn.length ? Math.min(...turn) : null,
  };
}

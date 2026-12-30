import { db } from "../db";
import { shops, type Shop } from "@shared/schema";
import { cityPath, slugify } from "@shared/seo-paths";
import { US_STATES, lookupCity, resolvePlace, resolvePlaceIn } from "../geo";
import { countryName, countryOf, currencyFor, isCountry, isUS } from "@shared/countries";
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
  /** ISO country ("US" for every page from before 10IS went worldwide). */
  country: string;
  path: string;
  point: Point;
  shops: CityShop[];
  indexable: boolean;
  nearby: Array<{ city: string; state: string; country: string; path: string; shops: number; distanceMiles: number }>;
}

interface Placed {
  shop: Shop;
  point: Point;
  city: string;
  state: string;
  country: string;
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
    if (!isUS(s.country)) {
      // Outside the US a shop's city page is the town it typed, in its own country.
      const cc = countryOf(s.country);
      const town = s.city ? resolvePlaceIn(s.city, cc) : null;
      if (s.city?.trim()) out.push({ shop: s, point, city: town?.city ?? titleCase(s.city.trim()), state: "", country: cc });
      continue;
    }
    const place = (s.zip && resolvePlace(s.zip)) || (s.city ? resolvePlace(s.state ? `${s.city}, ${s.state}` : s.city) : null);
    if (!place) continue;
    // A shop that typed its city keeps that name (people search "Brooklyn", not the ZIP's post-office name).
    const city = s.city?.trim() && lookupCity(s.city.trim(), place.state) ? titleCase(s.city.trim()) : place.city;
    out.push({ shop: s, point, city, state: place.state, country: "US" });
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
export async function listCities(given?: Placed[]): Promise<Array<{ city: string; state: string; country: string; path: string; shops: number }>> {
  const placed = given ?? (await placedShops());
  const map = new Map<string, { city: string; state: string; country: string; path: string; shops: number }>();
  for (const p of placed) {
    const path = cityPath(p);
    const hit = map.get(path);
    if (hit) hit.shops++;
    else map.set(path, { city: p.city, state: p.state, country: p.country, path, shops: 1 });
  }
  // US cities first (our main market), in the same order as always; then other countries.
  const us = (c: { country: string }) => (c.country === "US" ? 0 : 1);
  return [...map.values()].sort((a, b) => us(a) - us(b) || a.country.localeCompare(b.country) || a.state.localeCompare(b.state) || a.city.localeCompare(b.city));
}

/** Where a listed city is, for "nearby cities". */
function cityPoint(c: { city: string; state: string; country: string }): Point | null {
  const p = c.country === "US" ? lookupCity(c.city, c.state) : resolvePlaceIn(c.city, c.country);
  return p ? { lat: p.latitude, lng: p.longitude } : null;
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
      const p = cityPoint(c);
      return p ? { ...c, distanceMiles: Math.round(distanceMiles(point, p)) } : null;
    })
    .filter((c): c is NonNullable<typeof c> => !!c && c.distanceMiles <= NEARBY_CITY_MILES)
    .sort((a, b) => a.distanceMiles - b.distanceMiles)
    .slice(0, 8);
  return {
    city: name,
    state,
    stateName: US_STATES[state],
    country: "US",
    path: cityPath({ city: name, state }),
    point,
    shops: list,
    // Only cities a 10IS shop is actually in. A suburb that merely has one nearby is not its own page
    // (no near-identical "doorway" pages); it still renders for the person who typed it, as noindex.
    indexable: list.length > 0 && cities.some((x) => x.path === cityPath({ city: name, state })),
    nearby,
  };
}

/** One city outside the US, from "/:country/stringers/:city" (e.g. /gb/stringers/liverpool). */
export async function worldCityPage(countryParam: string, citySlug: string): Promise<CityPage | null> {
  const cc = countryParam.toUpperCase();
  if (!isCountry(cc) || isUS(cc) || !/^[a-z0-9-]{1,80}$/.test(citySlug)) return null;
  const placed = await placedShops();
  const known = placed.find((p) => p.country === cc && slugify(p.city) === citySlug);
  const typed = known?.city ?? citySlug.split("-").map((w) => w[0].toUpperCase() + w.slice(1)).join(" ");
  const town = resolvePlaceIn(typed, cc);
  // A town we can't find offline still has a page if a shop is there (we know where the shop is).
  const point = town ? { lat: town.latitude, lng: town.longitude } : known?.point;
  if (!point) return null;
  const name = known?.city ?? town!.city;
  const list = byDistance(point, placed, CITY_RADIUS_MILES);
  const cities = await listCities(placed);
  const path = cityPath({ city: name, state: "", country: cc });
  const nearby = cities
    .filter((c) => c.path !== path)
    .map((c) => {
      const p = cityPoint(c);
      return p ? { ...c, distanceMiles: Math.round(distanceMiles(point, p)) } : null;
    })
    .filter((c): c is NonNullable<typeof c> => !!c && c.distanceMiles <= NEARBY_CITY_MILES)
    .sort((a, b) => a.distanceMiles - b.distanceMiles)
    .slice(0, 8);
  return {
    city: name,
    state: "",
    stateName: countryName(cc, "en"),
    country: cc,
    path,
    point,
    shops: list,
    indexable: list.length > 0 && cities.some((x) => x.path === path),
    nearby,
  };
}

/** Facts for the page's FAQ, from the shops' own prices and turnaround. Nothing invented. */
export function cityFacts(list: CityShop[]) {
  const live = list.filter((x) => x.shop.acceptingBookings);
  // Prices in different currencies can't be compared: use the one most shops here price in.
  const cur = (s: Shop) => s.currency ?? currencyFor(s.country);
  const counts = new Map<string, number>();
  for (const x of live) counts.set(cur(x.shop), (counts.get(cur(x.shop)) ?? 0) + 1);
  const currency = [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "USD";
  const prices = live.filter((x) => cur(x.shop) === currency).map((x) => x.shop.labourCents).filter((c) => c > 0);
  const turn = live.map((x) => x.shop.turnaroundHours);
  return {
    shops: list.length,
    booking: live.length,
    minLabourCents: prices.length ? Math.min(...prices) : null,
    maxLabourCents: prices.length ? Math.max(...prices) : null,
    fastestHours: turn.length ? Math.min(...turn) : null,
    currency,
  };
}

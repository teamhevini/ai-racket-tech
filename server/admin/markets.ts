import type { Router } from "express";
import { pctChange } from "@shared/admin-range";
import { asyncHandler } from "../auth";
import { STATE_FIPS, US_STATES, lookupCity, normaliseState, resolvePlace } from "../geo";
import { inRange, loadFacts, plansAt, type Facts } from "./facts";
import { metric, rangeOf, rangePayload } from "./http";

/**
 * Markets and locations: where players are, where shops are, and where the gaps are.
 *
 * Every person, shop, booking and search is placed at city level (state, city, ZIP)
 * and counted into one area per level, or into an "unknown location" bucket, so the
 * areas plus unknown always add up to the totals. Nothing finer than a ZIP is used.
 */

export type Level = "state" | "city" | "zip";
const LEVELS: Level[] = ["state", "city", "zip"];

interface Loc {
  city: string | null;
  state: string | null;
  zip: string | null;
}
const NOWHERE: Loc = { city: null, state: null, zip: null };

/** Tidy a stored location: fill state/city from the ZIP, or state from the city. */
const memo = new Map<string, Loc>();
function normalise(city: string | null, state: string | null, zip: string | null): Loc {
  const mk = `${city}|${state}|${zip}`;
  const hit = memo.get(mk);
  if (hit) return hit;
  const out = normaliseRaw(city, state, zip);
  if (memo.size > 20_000) memo.clear();
  memo.set(mk, out);
  return out;
}
function normaliseRaw(city: string | null, state: string | null, zip: string | null): Loc {
  let c = city?.trim() || null;
  let s = normaliseState(state);
  const z = zip && /^\d{5}$/.test(zip.trim()) ? zip.trim() : null;
  if (z && (!c || !s)) {
    const p = resolvePlace(z);
    if (p) {
      s ??= p.state;
      c ??= p.city;
    }
  }
  if (c && !s) {
    const p = resolvePlace(c);
    if (p) {
      s = p.state;
      c = p.city;
    }
  }
  return { city: c, state: s, zip: z };
}

/** Area key at a level, or null when the location isn't known that finely. */
function keyOf(l: Loc, level: Level): string | null {
  if (level === "state") return l.state;
  if (level === "city") return l.city && l.state ? `${l.city.toLowerCase()}|${l.state}` : null;
  return l.zip;
}

export interface AreaRow {
  key: string;
  label: string;
  city: string | null;
  state: string | null;
  zip: string | null;
  fips?: string | null;
  lat?: number | null;
  lng?: number | null;
  players: number;
  newPlayers: number;
  newPlayersPrev: number;
  growth: number | null;
  shops: number;
  bookings: number;
  bookingsPrev: number;
  searches: number;
  searchesPrev: number;
  signups: number;
  paying: number;
  playersPerShop: number | null;
  bookingsPerShop: number | null;
  bookingRate: number | null;
}

type Counts = Omit<AreaRow, "key" | "label" | "city" | "state" | "zip" | "fips" | "lat" | "lng" | "growth" | "playersPerShop" | "bookingsPerShop" | "bookingRate">;
const zero = (): Counts => ({ players: 0, newPlayers: 0, newPlayersPrev: 0, shops: 0, bookings: 0, bookingsPrev: 0, searches: 0, searchesPrev: 0, signups: 0, paying: 0 });
const round1 = (n: number) => Math.round(n * 10) / 10;

function finish(c: Counts, id: { key: string; label: string; city: string | null; state: string | null; zip: string | null }): AreaRow {
  return {
    ...id,
    ...c,
    growth: c.newPlayers || c.newPlayersPrev ? (() => {
      const g = pctChange(c.newPlayers, c.newPlayersPrev);
      return g == null ? null : round1(g);
    })() : 0,
    playersPerShop: c.shops ? round1(c.players / c.shops) : null,
    bookingsPerShop: c.shops ? round1(c.bookings / c.shops) : null,
    bookingRate: c.players ? Math.round((c.bookings / c.players) * 1000) / 1000 : null,
  };
}

/** Everything placed once, so each level is just a different key. */
interface Placed {
  players: Array<{ id: number; loc: Loc; createdAt: Date }>;
  shops: Array<{ id: number; loc: Loc; createdAt: Date }>;
  shopLoc: Map<number, Loc>;
  bookings: Array<{ shopId: number; at: Date }>;
  searches: Array<{ loc: Loc; at: Date }>;
  signups: Array<{ loc: Loc; at: Date }>;
  paying: Loc[];
}

function place(f: Facts, now: Date): Placed {
  const userLoc = new Map(f.customers.map((u) => [u.id, normalise(u.homeCity, u.homeState, u.homeZip)]));
  const shopLoc = new Map(f.shops.map((s) => [s.id, normalise(s.city, s.state, s.zip)]));
  const brandOwner = new Map(f.brands.map((b) => [b.id, b.ownerUserId]));
  const paying: Loc[] = [];
  for (const e of plansAt(f, now).values()) {
    if (e.mrrCents <= 0) continue;
    if (e.subjectType === "shop") paying.push(shopLoc.get(e.subjectId) ?? NOWHERE);
    else if (e.subjectType === "brand") {
      const owner = brandOwner.get(e.subjectId);
      paying.push((owner && userLoc.get(owner)) || NOWHERE);
    } else if (!f.adminIds.has(e.subjectId)) paying.push(userLoc.get(e.subjectId) ?? NOWHERE);
  }
  return {
    players: f.customers.filter((u) => u.accountType === "player").map((u) => ({ id: u.id, loc: userLoc.get(u.id)!, createdAt: u.createdAt })),
    shops: f.shops.map((s) => ({ id: s.id, loc: shopLoc.get(s.id)!, createdAt: s.createdAt })),
    shopLoc,
    // Walk-ins are a shop's own counter trade, not players finding them through 10IS.
    bookings: f.bookings.filter((b) => b.source !== "walk-in").map((b) => ({ shopId: b.shopId, at: b.at })),
    searches: f.activity.filter((a) => a.kind === "stringer_search").map((a) => ({ loc: normalise(a.city, a.state, a.zip), at: a.at })),
    signups: f.customers.map((u) => ({ loc: userLoc.get(u.id)!, at: u.createdAt })),
    paying,
  };
}

function aggregate(p: Placed, level: Level, r: { from: Date; to: Date; prevFrom: Date; prevTo: Date }) {
  const areas = new Map<string, { c: Counts; city: string | null; state: string | null; zip: string | null }>();
  const unknown = zero();
  const bump = (loc: Loc, fn: (c: Counts) => void) => {
    const k = keyOf(loc, level);
    if (!k) return fn(unknown);
    let a = areas.get(k);
    if (!a) {
      a = {
        c: zero(),
        city: level === "state" ? null : loc.city,
        state: loc.state,
        zip: level === "zip" ? loc.zip : null,
      };
      areas.set(k, a);
    }
    fn(a.c);
  };
  for (const u of p.players)
    bump(u.loc, (c) => {
      c.players++;
      if (inRange(u.createdAt, r.from, r.to)) c.newPlayers++;
      if (inRange(u.createdAt, r.prevFrom, r.prevTo)) c.newPlayersPrev++;
    });
  for (const s of p.shops) bump(s.loc, (c) => c.shops++);
  for (const b of p.bookings) {
    const inNow = inRange(b.at, r.from, r.to);
    const inPrev = inRange(b.at, r.prevFrom, r.prevTo);
    if (!inNow && !inPrev) continue;
    bump(p.shopLoc.get(b.shopId) ?? NOWHERE, (c) => (inNow ? c.bookings++ : c.bookingsPrev++));
  }
  for (const s of p.searches) {
    const inNow = inRange(s.at, r.from, r.to);
    const inPrev = inRange(s.at, r.prevFrom, r.prevTo);
    if (!inNow && !inPrev) continue;
    bump(s.loc, (c) => (inNow ? c.searches++ : c.searchesPrev++));
  }
  for (const s of p.signups) if (inRange(s.at, r.from, r.to)) bump(s.loc, (c) => c.signups++);
  for (const l of p.paying) bump(l, (c) => c.paying++);

  const rows = [...areas.entries()].map(([key, a]) => {
    const label =
      level === "state" ? US_STATES[a.state!] ?? a.state! : level === "city" ? `${a.city}, ${a.state}` : `${a.zip}${a.city ? ` · ${a.city}, ${a.state}` : ""}`;
    const row = finish(a.c, { key, label, city: a.city, state: a.state, zip: a.zip });
    if (level === "state") row.fips = a.state ? STATE_FIPS[a.state] ?? null : null;
    if (level === "city" && a.city && a.state) {
      const c = lookupCity(a.city, a.state);
      row.lat = c ? round1000(c.latitude) : null;
      row.lng = c ? round1000(c.longitude) : null;
    }
    return row;
  });
  rows.sort((a, b) => b.players - a.players || b.searches - a.searches || b.shops - a.shops || a.label.localeCompare(b.label));
  return { rows, unknown: finish(unknown, { key: "unknown", label: "Unknown location", city: null, state: null, zip: null }) };
}
const round1000 = (n: number) => Math.round(n * 1000) / 1000;

/** Great-circle-ish distance in miles, good enough to name the nearest shop city. */
function miles(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 3959 * 2 * Math.asin(Math.sqrt(h));
}

/** City-level coverage at an instant: players with a city, and how many have a shop in it. */
function coverageAt(p: Placed, at: Date) {
  const shopCities = new Set(p.shops.filter((s) => s.createdAt <= at).map((s) => keyOf(s.loc, "city")).filter(Boolean));
  let players = 0;
  let located = 0;
  let withCity = 0;
  let covered = 0;
  const areasWithPlayers = new Set<string>();
  for (const u of p.players) {
    if (u.createdAt > at) continue;
    players++;
    if (u.loc.city || u.loc.state || u.loc.zip) located++;
    const k = keyOf(u.loc, "city");
    if (!k) continue;
    withCity++;
    areasWithPlayers.add(k);
    if (shopCities.has(k)) covered++;
  }
  return { players, located, withCity, covered, uncovered: withCity - covered, areasWithPlayers: areasWithPlayers.size, areasWithShops: shopCities.size };
}

export function registerMarkets(r: Router) {
  r.get(
    "/api/admin/cc/markets",
    asyncHandler(async (req, res) => {
      const f = await loadFacts();
      const range = rangeOf(req, f);
      const level: Level = LEVELS.includes(req.query.level as Level) ? (req.query.level as Level) : "city";
      const now = new Date();
      const p = place(f, now);

      const selected = aggregate(p, level, range);
      const states = level === "state" ? selected : aggregate(p, "state", range);
      const cities = level === "city" ? selected : aggregate(p, "city", range);

      const sum = (k: keyof Counts) => selected.rows.reduce((n, x) => n + x[k], 0) + selected.unknown[k];
      const totals = {
        players: sum("players"),
        newPlayers: sum("newPlayers"),
        newPlayersPrev: sum("newPlayersPrev"),
        shops: sum("shops"),
        bookings: sum("bookings"),
        bookingsPrev: sum("bookingsPrev"),
        searches: sum("searches"),
        searchesPrev: sum("searchesPrev"),
        signups: sum("signups"),
        paying: sum("paying"),
      };

      const end = new Date(Math.min(range.to.getTime(), now.getTime()));
      const cov = coverageAt(p, end);
      const covPrev = coverageAt(p, range.prevTo);
      const pct = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
      const coverage = {
        playersCovered: cov.covered,
        playersWithCity: cov.withCity,
        playersLocated: cov.located,
        playersUncovered: cov.uncovered,
        pctCovered: pct(cov.covered, cov.players),
        pctLocated: pct(cov.located, cov.players),
      };

      const cards = [
        metric({ key: "areasPlayers", label: "Cities with players", value: cov.areasWithPlayers, prev: covPrev.areasWithPlayers, format: "int" }),
        metric({ key: "areasShops", label: "Cities with shops", value: cov.areasWithShops, prev: covPrev.areasWithShops, format: "int" }),
        metric({
          key: "coverage",
          label: "Coverage",
          value: pct(cov.covered, cov.players),
          prev: covPrev.players ? pct(covPrev.covered, covPrev.players) : null,
          format: "pct",
          hint: "Players whose home city has at least one 10IS shop",
        }),
        metric({
          key: "uncovered",
          label: "Players, no local shop",
          value: cov.uncovered,
          prev: covPrev.uncovered,
          format: "int",
          hint: "Players with a home city that has no 10IS shop yet",
        }),
        metric({ key: "searches", label: "Stringer searches", value: totals.searches, prev: totals.searchesPrev, format: "int" }),
      ];

      // The phone-a-shop list: cities with demand and no shop, biggest demand first.
      const shopPoints = cities.rows.filter((c) => c.shops > 0 && c.lat != null && c.lng != null);
      const gaps = cities.rows
        .filter((c) => c.shops === 0 && (c.players > 0 || c.searches > 0))
        .map((c) => {
          let nearest: { city: string; state: string; miles: number } | null = null;
          if (c.lat != null && c.lng != null) {
            for (const s of shopPoints) {
              const m = miles({ lat: c.lat, lng: c.lng }, { lat: s.lat!, lng: s.lng! });
              if (!nearest || m < nearest.miles) nearest = { city: s.city!, state: s.state!, miles: Math.round(m) };
            }
          }
          return { key: c.key, city: c.city!, state: c.state!, players: c.players, newPlayers: c.newPlayers, searches: c.searches, demand: c.players + c.searches, nearestShop: nearest };
        })
        .sort((a, b) => b.demand - a.demand || b.players - a.players || a.city.localeCompare(b.city))
        .slice(0, 50);

      // Growth needs a real base: at least 3 new players, and more than last period.
      const growing = selected.rows
        .filter((a) => a.newPlayers >= 3 && a.newPlayers > a.newPlayersPrev)
        .sort((a, b) => {
          const ga = (a.newPlayers - a.newPlayersPrev) / Math.max(a.newPlayersPrev, 1);
          const gb = (b.newPlayers - b.newPlayersPrev) / Math.max(b.newPlayersPrev, 1);
          return gb - ga || b.newPlayers - a.newPlayers;
        })
        .slice(0, 10)
        .map((a) => ({ key: a.key, label: a.label, state: a.state, players: a.players, newPlayers: a.newPlayers, newPlayersPrev: a.newPlayersPrev, growth: a.growth }));

      // "Gap" for the map: players whose city has no shop, rolled up to state.
      const gapByState = new Map<string, number>();
      for (const c of cities.rows) if (c.shops === 0 && c.state) gapByState.set(c.state, (gapByState.get(c.state) ?? 0) + c.players);
      const stateRows = states.rows.map((x) => ({ ...x, gapPlayers: x.state ? gapByState.get(x.state) ?? 0 : 0 }));
      const cityRows = cities.rows.filter((c) => c.lat != null && c.lng != null).map((c) => ({ ...c, gapPlayers: c.shops ? 0 : c.players }));

      res.json({
        range: rangePayload(range),
        level,
        totals,
        coverage,
        cards,
        areas: selected.rows,
        unknown: selected.unknown,
        states: stateRows,
        cities: cityRows,
        gaps,
        growing,
      });
    }),
  );
}

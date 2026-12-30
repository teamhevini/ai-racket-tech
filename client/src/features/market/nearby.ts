import * as React from "react";
import type { MarketShop } from "./types";

/** GET /api/stringers/nearby (server/routes/stringers.ts). */
export interface NearbyShopResult {
  kind: "shop";
  key: string;
  distanceMiles: number;
  saved: boolean;
  shop: MarketShop;
}
export interface NearbyPlaceResult {
  kind: "place";
  key: string;
  distanceMiles: number | null;
  saved: boolean;
  invited: boolean;
  place: { name: string; address: string; placeId: string; rating: number | null; ratingCount: number | null; openNow: boolean | null };
}
export type NearbyResult = NearbyShopResult | NearbyPlaceResult;

export interface NearbyResponse {
  /** country: where the search ran; unit: how that country measures distance. */
  origin: { label: string; source: "gps" | "search" | "home"; saveAs: string | null; country?: string; unit?: "mi" | "km" };
  radiusMiles: number;
  results: NearbyResult[];
  total: number;
  hidden: number;
  limited: boolean;
  /** Whether the search of every local stringer (Google) ran: off = not configured here. */
  places: "ok" | "off" | "error";
  signedIn: boolean;
}

/** Where to search from. Coordinates live only in memory for this visit. */
export type Spot = { kind: "gps"; lat: number; lng: number } | { kind: "text"; q: string } | { kind: "home" };

export const DEFAULT_RADIUS = 30;
export const WIDE_RADIUS = 100;

/** A typed place is looked up in `country` (left out: the US, as before). */
export function nearbyUrl(spot: Spot, radius: number, country?: string): string {
  const p = new URLSearchParams();
  if (spot.kind === "gps") {
    p.set("lat", spot.lat.toFixed(3));
    p.set("lng", spot.lng.toFixed(3));
  } else if (spot.kind === "text") {
    p.set("q", spot.q);
    if (country && country !== "US") p.set("country", country);
  } else p.set("home", "1");
  if (radius !== DEFAULT_RADIUS) p.set("radius", String(radius));
  return `/api/stringers/nearby?${p}`;
}

export function milesLabel(d: number | null): string | null {
  if (d === null) return null;
  // Shops are placed by ZIP, so very short distances are only roughly right.
  if (d < 1) return "Under 1 mi";
  return `${d < 10 ? d.toFixed(1) : Math.round(d)} mi`;
}

// ── Remembered on this device: the last typed place, or that location was used. Never coordinates.
const SPOT_KEY = "10is.nearby";
type Stored = { kind: "text"; q: string } | { kind: "gps" };
export function storedSpot(): Stored | null {
  try {
    const v = JSON.parse(localStorage.getItem(SPOT_KEY) ?? "null") as Stored | null;
    return v && (v.kind === "gps" || (v.kind === "text" && typeof v.q === "string" && v.q.length >= 2)) ? v : null;
  } catch {
    return null;
  }
}
export function storeSpot(s: Stored | null) {
  try {
    if (s) localStorage.setItem(SPOT_KEY, JSON.stringify(s));
    else localStorage.removeItem(SPOT_KEY);
  } catch {
    /* private mode */
  }
}

export type GeoState = "idle" | "locating" | "denied" | "unavailable";

/**
 * The browser's location, asked for only when the player taps "Use my location"
 * (or silently, when they've already allowed it). Rounded to about 100 m.
 */
export function useGeolocation() {
  const [state, setState] = React.useState<GeoState>("idle");
  const locate = React.useCallback(
    () =>
      new Promise<{ lat: number; lng: number } | null>((resolve) => {
        if (!("geolocation" in navigator)) {
          setState("unavailable");
          return resolve(null);
        }
        setState("locating");
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setState("idle");
            resolve({ lat: Number(pos.coords.latitude.toFixed(3)), lng: Number(pos.coords.longitude.toFixed(3)) });
          },
          (err) => {
            setState(err.code === err.PERMISSION_DENIED ? "denied" : "unavailable");
            resolve(null);
          },
          { timeout: 12_000, maximumAge: 10 * 60_000 },
        );
      }),
    [],
  );
  return { state, locate };
}

/** "granted" means we can locate without showing the browser prompt. */
export async function geolocationPermission(): Promise<PermissionState | "unknown"> {
  try {
    if (!navigator.permissions?.query) return "unknown";
    return (await navigator.permissions.query({ name: "geolocation" as PermissionName })).state;
  } catch {
    return "unknown";
  }
}

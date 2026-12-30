import { Router } from "express";
import { z } from "zod";
import { asyncHandler, currentUser, requireAuth } from "../auth";
import { storage } from "../storage";
import { recordActivity } from "../activity";
import { resolvePlaceIn, type Place } from "../geo";
import { geocodeWithPlaces } from "../places";
import { nearestCity } from "../world";
import { countryName, countryOf, isUS, normalisePostal } from "@shared/countries";
import { localeOf, t } from "../i18n";
import { parseBody } from "./util";

/**
 * A player's home area: city, state and ZIP only. Never coordinates, never an IP.
 * Used to find stringers nearby and to show 10IS where players are.
 */
export const locationRouter = Router();

locationRouter.use("/api/account/location", requireAuth);

const view = (u: { homeCity: string | null; homeState: string | null; homeZip: string | null; locationSource: string | null; country: string | null }) => ({
  homeCity: u.homeCity,
  homeState: u.homeState,
  homeZip: u.homeZip,
  locationSource: u.locationSource,
  /** Always set: accounts from before 10IS went worldwide are in the US. */
  country: countryOf(u.country),
});

locationRouter.get(
  "/api/account/location",
  asyncHandler(async (req, res) => {
    res.json(view(currentUser(req)));
  }),
);

const bodySchema = z.union([
  z.object({ clear: z.literal(true) }),
  z.object({
    text: z.string().trim().min(1, "Enter a ZIP code or a city").max(120),
    /** Left out = the account's country (the US for every account from before 10IS went worldwide). */
    country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).optional(),
  }),
]);

/**
 * Outside the US most people type just their postcode ("L1 8JQ"), and the offline town list has no
 * postcodes. With a Google key, the postcode becomes a point and its nearest town names the area;
 * we keep the postcode as typed and the town, never the point itself. Without a key, the caller asks
 * for the town too. US input never comes here: ZIPs are offline.
 */
async function placePostcodeAlone(text: string, country: string): Promise<Place | null> {
  if (isUS(country)) return null;
  const postcode = normalisePostal(country, text);
  if (!postcode) return null;
  const point = await geocodeWithPlaces(postcode, country, countryName(country, "en"));
  const town = point ? nearestCity(point.lat, point.lng) : null;
  if (!point || !town || town.country !== country) return null;
  return { zip: postcode, city: town.name, state: town.admin, latitude: town.lat, longitude: town.lng, country };
}

locationRouter.patch(
  "/api/account/location",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(bodySchema, req.body, res);
    if (!data) return;
    if ("clear" in data) {
      // The account's country stays: it also decides currency, distances and consent rules.
      const updated = await storage.updateUser(user.id, { homeCity: null, homeState: null, homeZip: null, locationSource: null, locationUpdatedAt: new Date() });
      return res.json(view(updated));
    }
    const country = countryOf(data.country ?? user.country);
    const place = resolvePlaceIn(data.text, country) ?? (await placePostcodeAlone(data.text, country));
    if (!place) {
      const locale = localeOf(req);
      const postcode = isUS(country) ? null : normalisePostal(country, data.text);
      const message = isUS(country)
        ? t(locale, "placeNotFoundUS")
        : postcode
          ? t(locale, "postcodeNeedsTown", { postcode })
          : t(locale, "placeNotFound", { country: countryName(country, locale) });
      return res.status(400).json({ message, field: "text" });
    }
    // Keep a ZIP or postcode only if they typed one; for "City, ST" we don't invent one.
    const typedZip = isUS(country) ? /\b\d{5}\b/.test(data.text) : !!place.zip;
    const updated = await storage.updateUser(user.id, {
      homeCity: place.city,
      homeState: place.state,
      homeZip: typedZip ? place.zip : null,
      // Null stays null for the US, so nothing changes for existing American accounts.
      ...(isUS(country) && !user.country ? {} : { country }),
      locationSource: "entered",
      locationUpdatedAt: new Date(),
    });
    await recordActivity(user.id, "location_set", { place: typedZip ? place : { city: place.city, state: place.state, zip: null as unknown as string, country } });
    res.json(view(updated));
  }),
);

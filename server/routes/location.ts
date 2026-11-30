import { Router } from "express";
import { z } from "zod";
import { asyncHandler, currentUser, requireAuth } from "../auth";
import { storage } from "../storage";
import { recordActivity } from "../activity";
import { resolvePlace } from "../geo";
import { parseBody } from "./util";

/**
 * A player's home area: city, state and ZIP only. Never coordinates, never an IP.
 * Used to find stringers nearby and to show 10IS where players are.
 */
export const locationRouter = Router();

locationRouter.use("/api/account/location", requireAuth);

const view = (u: { homeCity: string | null; homeState: string | null; homeZip: string | null; locationSource: string | null }) => ({
  homeCity: u.homeCity,
  homeState: u.homeState,
  homeZip: u.homeZip,
  locationSource: u.locationSource,
});

locationRouter.get(
  "/api/account/location",
  asyncHandler(async (req, res) => {
    res.json(view(currentUser(req)));
  }),
);

const bodySchema = z.union([
  z.object({ clear: z.literal(true) }),
  z.object({ text: z.string().trim().min(1, "Enter a ZIP code or a city").max(120) }),
]);

locationRouter.patch(
  "/api/account/location",
  asyncHandler(async (req, res) => {
    const user = currentUser(req);
    const data = parseBody(bodySchema, req.body, res);
    if (!data) return;
    if ("clear" in data) {
      const updated = await storage.updateUser(user.id, { homeCity: null, homeState: null, homeZip: null, locationSource: null, locationUpdatedAt: new Date() });
      return res.json(view(updated));
    }
    const place = resolvePlace(data.text);
    if (!place) {
      return res.status(400).json({ message: "We couldn't find that place. Try a 5-digit US ZIP code or “City, ST”.", field: "text" });
    }
    // Keep a ZIP only if they typed one; for "City, ST" we don't invent one.
    const typedZip = /\b\d{5}\b/.test(data.text);
    const updated = await storage.updateUser(user.id, {
      homeCity: place.city,
      homeState: place.state,
      homeZip: typedZip ? place.zip : null,
      locationSource: "entered",
      locationUpdatedAt: new Date(),
    });
    await recordActivity(user.id, "location_set", { place: typedZip ? place : { city: place.city, state: place.state, zip: null as unknown as string } });
    res.json(view(updated));
  }),
);

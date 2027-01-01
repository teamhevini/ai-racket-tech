import { Router } from "express";
import { z } from "zod";
import { loadUser, rateLimit } from "../auth";
import { ipOf, recordHit, whoOf } from "../visits/record";

/** Where the site's own visit counter reports to (client/src/lib/visits.ts). It always answers 204 and says nothing back. */
export const visitRouter = Router();

const text = (max: number) => z.string().max(max).optional().catch(undefined);
const flag = z.boolean().optional().catch(undefined);
const body = z.object({
  kind: z.enum(["view", "time"]),
  path: text(500),
  seconds: z.number().min(0).max(3600).optional().catch(undefined),
  referrer: text(2000),
  utm: z.object({ source: text(200), medium: text(200), campaign: text(200) }).optional().catch(undefined),
  timeZone: text(80),
  touch: flag,
  webdriver: flag,
  team: flag,
});

visitRouter.post("/api/visit", rateLimit({ windowMs: 60_000, max: 120, key: (req) => `visit:${ipOf(req)}` }), async (req, res) => {
  res.status(204).end();
  try {
    const hit = body.safeParse(req.body);
    const host = req.get("host") ?? "";
    const origin = req.get("origin");
    // Only our own pages count: another site can't add to the numbers from a visitor's browser.
    if (!hit.success || (origin && origin.replace(/^https?:\/\//, "") !== host)) return;
    const user = await loadUser(req);
    await recordHit(whoOf(req), { ...hit.data, signedIn: !!user, isAdmin: !!user?.isAdmin, acceptLanguage: req.get("accept-language"), ownHost: host });
  } catch (err) {
    console.error("[visits] not counted:", err);
  }
});

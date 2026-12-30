import { Router } from "express";
import { asyncHandler } from "../auth";
import { parseId } from "./util";
import { catalogProfiles, hasEvidence } from "../racket-profiles";

export const racketProfilesRouter = Router();

/** Which catalog frames have outside evidence, for "play profile" badges in the catalog. */
racketProfilesRouter.get(
  "/api/racket-profiles",
  asyncHandler(async (_req, res) => {
    const { catalog, profiles } = await catalogProfiles();
    res.set("Cache-Control", "public, max-age=300");
    res.json(
      catalog
        .filter(hasEvidence)
        .map((r) => profiles.get(r.id)!)
        .map((p) => ({ racketId: p.racketId, coverage: p.coverage, playSources: p.playSources })),
    );
  }),
);

/** Up to three frames side by side, in the order asked for. */
racketProfilesRouter.get(
  "/api/racket-profiles/compare",
  asyncHandler(async (req, res) => {
    const raw = typeof req.query.ids === "string" ? req.query.ids : "";
    const ids = [...new Set(raw.split(",").map((s) => parseId(s.trim())).filter((x): x is number => !!x))].slice(0, 3);
    const { catalog, profiles } = await catalogProfiles();
    const byId = new Map(catalog.map((r) => [r.id, r]));
    res.json(ids.filter((id) => byId.has(id)).map((id) => ({ racket: byId.get(id)!, profile: profiles.get(id)! })));
  }),
);

racketProfilesRouter.get(
  "/api/racket-profiles/:id",
  asyncHandler(async (req, res) => {
    const id = parseId(req.params.id);
    const { catalog, profiles } = await catalogProfiles();
    const racket = id ? catalog.find((r) => r.id === id) : undefined;
    if (!racket) return res.status(404).json({ message: "Racket not found" });
    res.json({ racket, profile: profiles.get(racket.id) });
  }),
);

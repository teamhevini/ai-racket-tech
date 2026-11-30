import type { Router } from "express";
import { asyncHandler } from "../auth";
import { loadFacts } from "./facts";
import { rangeOf, rangePayload } from "./http";

/** Investors section of the command centre. (Stub: replaced by the section build.) */
export function registerInvestors(r: Router) {
  r.get(
    "/api/admin/cc/investors",
    asyncHandler(async (req, res) => {
      const f = await loadFacts();
      res.json({ range: rangePayload(rangeOf(req, f)) });
    }),
  );
}

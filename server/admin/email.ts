import type { Router } from "express";
import { asyncHandler } from "../auth";
import { loadFacts } from "./facts";
import { rangeOf, rangePayload } from "./http";

/** Email section of the command centre. (Stub: replaced by the section build.) */
export function registerEmail(r: Router) {
  r.get(
    "/api/admin/cc/email",
    asyncHandler(async (req, res) => {
      const f = await loadFacts();
      res.json({ range: rangePayload(rangeOf(req, f)) });
    }),
  );
}

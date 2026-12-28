import { Router } from "express";
import { createHash, timingSafeEqual } from "node:crypto";
import { asyncHandler, rateLimit } from "../auth";
import { opsStatus } from "../ops/status";

/**
 * GET /api/ops/status: how 10IS is doing, for the agents in agents/. Read only, counts only.
 * Needs "Authorization: Bearer <OPS_READ_TOKEN>". The token opens this one page and nothing else.
 * With no token set, the page doesn't exist.
 */
export const opsRouter = Router();
const digest = (s: string) => createHash("sha256").update(s).digest();

opsRouter.get(
  "/api/ops/status",
  rateLimit({ windowMs: 60 * 60_000, max: 60 }),
  asyncHandler(async (req, res) => {
    const token = process.env.OPS_READ_TOKEN?.trim();
    // A short token could be guessed. Treat it as not set.
    if (!token || token.length < 32) return res.status(404).json({ message: "Not found" });
    if (!timingSafeEqual(digest(req.get("authorization") ?? ""), digest(`Bearer ${token}`))) return res.status(401).json({ message: "Unauthorized" });
    res.setHeader("Cache-Control", "no-store");
    res.json(await opsStatus());
  }),
);

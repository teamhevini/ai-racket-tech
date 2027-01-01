import { Router } from "express";
import { asyncHandler, requireAdmin } from "../auth";
import { noStore } from "../admin/http";
import { loadFacts } from "../admin/facts";
import { registerOverview } from "../admin/overview";
import { registerVisitors } from "../admin/visitors";
import { registerCustomers } from "../admin/customers";
import { registerMarkets } from "../admin/markets";
import { registerInvites } from "../admin/invites";
import { registerRevenue } from "../admin/revenue";
import { registerEngagement } from "../admin/engagement";
import { registerEmail } from "../admin/email";
import { registerInvestors } from "../admin/investors";
import { registerRequests } from "../admin/requests";
import { registerReconcile } from "../admin/reconcile";
import { registerStripeSync } from "../admin/stripe-sync";

/**
 * The command centre API. Every route lives under /api/admin/cc and sits behind
 * requireAdmin, checked on the server for every request: signed-out callers get 401,
 * signed-in non-admins get 403, and neither gets a byte of data.
 * (adminRouter guards /api/admin too; this router guards itself so it stays safe
 * even if it's ever mounted on its own.)
 */
export const adminCcRouter = Router();
adminCcRouter.use("/api/admin/cc", requireAdmin, noStore);

adminCcRouter.get(
  "/api/admin/cc/meta",
  asyncHandler(async (_req, res) => {
    const f = await loadFacts();
    const key = process.env.STRIPE_SECRET_KEY ?? "";
    res.json({
      environment: process.env.SEED_DEMO === "1" ? "preview" : process.env.NODE_ENV === "production" ? "production" : "development",
      demoData: f.customers.some((u) => u.demo),
      stripe: key ? (key.startsWith("sk_live_") || key.startsWith("rk_live_") ? "live" : "test") : "off",
      email: !!process.env.RESEND_API_KEY,
      earliest: f.earliest.toISOString(),
      generatedAt: f.loadedAt.toISOString(),
    });
  }),
);

registerOverview(adminCcRouter);
registerVisitors(adminCcRouter);
registerCustomers(adminCcRouter);
registerMarkets(adminCcRouter);
registerInvites(adminCcRouter);
registerRevenue(adminCcRouter);
registerEngagement(adminCcRouter);
registerEmail(adminCcRouter);
registerInvestors(adminCcRouter);
registerReconcile(adminCcRouter);
registerStripeSync(adminCcRouter);
registerRequests(adminCcRouter);

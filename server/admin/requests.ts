import type { Router } from "express";
import { asc, count, desc, eq, sql } from "drizzle-orm";
import { contactRequests, courtWaitlist } from "@shared/schema";
import { adminLabel } from "@shared/contact-form";
import { asyncHandler } from "../auth";
import { db } from "../db";
import { parseId } from "../routes/util";

/** What people asked for: contact form requests, and how many players want court booking. */
export function registerRequests(r: Router) {
  r.get(
    "/api/admin/cc/requests",
    asyncHandler(async (_req, res) => {
      const [[courts], [open], rows] = await Promise.all([
        db.select({ n: count() }).from(courtWaitlist),
        db.select({ n: sql<number>`count(*) filter (where ${contactRequests.answeredAt} is null)::int` }).from(contactRequests),
        db.select().from(contactRequests).orderBy(asc(sql`${contactRequests.answeredAt} is not null`), desc(contactRequests.createdAt)).limit(50),
      ]);
      res.json({
        courtWaitlist: courts.n,
        open: open.n,
        requests: rows.map((x) => ({
          id: x.id,
          business: adminLabel(x.businessType),
          need: adminLabel(x.need),
          size: adminLabel(x.size),
          email: x.email,
          note: x.note,
          answered: !!x.answeredAt,
          createdAt: x.createdAt,
        })),
      });
    }),
  );

  r.patch(
    "/api/admin/cc/requests/:id",
    asyncHandler(async (req, res) => {
      const id = parseId(req.params.id);
      if (!id) return res.status(404).json({ message: "No such request" });
      const answered = req.body?.answered === true;
      const [row] = await db.update(contactRequests).set({ answeredAt: answered ? new Date() : null }).where(eq(contactRequests.id, id)).returning({ id: contactRequests.id });
      if (!row) return res.status(404).json({ message: "No such request" });
      res.json({ id, answered });
    }),
  );
}

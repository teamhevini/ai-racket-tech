import { z } from "zod";

/**
 * The choices on the contact form. At most five per list, so nobody has to scroll a dropdown.
 * Labels live in contact.json (one per language); admin reads the English ones below.
 * The ids are stored, so keep old ones working when a choice changes.
 */
export const BUSINESS_TYPES = ["stringer", "retailer", "string_brand"] as const;
export type BusinessType = (typeof BUSINESS_TYPES)[number];

export const NEEDS: Record<BusinessType, readonly string[]> = {
  stringer: ["open_shop", "claim_listing", "more_bookings", "sample_installs", "fix_problem"],
  retailer: ["list_prices", "fix_listing", "commission", "reports", "fix_problem"],
  string_brand: ["brand_page", "sponsored", "samples", "insights", "fix_problem"],
};

/** How big the business is, in the number that matters for its type. */
export const SIZES: Record<BusinessType, readonly string[]> = {
  stringer: ["not_yet", "under_5", "5_20", "21_50", "over_50"],
  retailer: ["1_10", "11_50", "51_200", "over_200", "unsure"],
  string_brand: ["1_5", "6_15", "16_30", "over_30", "unsure"],
};

/** Choices people can finish by themselves right now, and where. */
export const SELF_SERVE: Record<string, string> = { open_shop: "/shop/new", list_prices: "/brand/new", brand_page: "/brand/new" };

const LABELS: Record<string, string> = {
  stringer: "Stringer", retailer: "Retail shop", string_brand: "String brand",
  open_shop: "Open a shop", claim_listing: "Claim or fix a listing", more_bookings: "Take more than 20 bookings a month", sample_installs: "Get paid to install sample strings",
  list_prices: "List prices", fix_listing: "Fix a listing", commission: "Ask about commission", reports: "See clicks and sales",
  brand_page: "Set up or claim a brand page", sponsored: "Run a labeled ad", samples: "Run a sample program", insights: "See what players choose",
  fix_problem: "Fix a problem", not_yet: "Not stringing yet", unsure: "Not sure",
};
export const adminLabel = (id: string) => LABELS[id] ?? id.replace(/^under_/, "Under ").replace(/^over_/, "More than ").replace(/^(\d+)_(\d+)$/, "$1 to $2");

export const contactRequestSchema = z
  .object({
    businessType: z.enum(BUSINESS_TYPES),
    need: z.string(),
    size: z.string(),
    email: z.string().trim().toLowerCase().email("Enter a valid email address").max(200),
    note: z.string().trim().max(1000).optional().nullable().transform((v) => v || null),
    /** Hidden from people; only bots fill it in. */
    company_site: z.string().max(500).optional(),
  })
  .superRefine((v, ctx) => {
    if (!NEEDS[v.businessType].includes(v.need)) ctx.addIssue({ code: "custom", path: ["need"], message: "Pick one from the list" });
    if (!SIZES[v.businessType].includes(v.size)) ctx.addIssue({ code: "custom", path: ["size"], message: "Pick one from the list" });
  });
export type ContactRequestInput = z.input<typeof contactRequestSchema>;

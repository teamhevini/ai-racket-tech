import type { Request } from "express";
import { isUS } from "@shared/countries";
import { localeOf } from "./i18n";

/**
 * Settings every Stripe Checkout shares, for selling outside the US.
 *
 * - Checkout speaks the person's language.
 * - Prices stay in US dollars. Stripe's Adaptive Pricing (a dashboard switch, no
 *   code) shows them in the buyer's own currency and Stripe takes the exchange risk.
 * - Tax: off until STRIPE_AUTOMATIC_TAX=1. Turn it on only once the tax
 *   registrations are added in Stripe Tax (see docs/worldwide.md). Then US prices
 *   get sales tax added at checkout as American shoppers expect, and prices
 *   everywhere else include tax, as UK and EU law requires for consumers.
 */
export function checkoutOptions(
  req: Request,
  buyer: { country: string | null; hasCustomer: boolean; business?: boolean },
) {
  const tax = process.env.STRIPE_AUTOMATIC_TAX === "1";
  const locale = localeOf(req);
  return {
    session: {
      locale,
      ...(tax
        ? {
            automatic_tax: { enabled: true },
            billing_address_collection: "required" as const,
            ...(buyer.hasCustomer ? { customer_update: { address: "auto" as const, name: "auto" as const } } : {}),
            // Shops are businesses: a VAT number means no VAT charged to them (reverse charge).
            ...(buyer.business ? { tax_id_collection: { enabled: true } } : {}),
          }
        : {}),
    },
    taxBehavior: tax ? { tax_behavior: isUS(buyer.country) ? ("exclusive" as const) : ("inclusive" as const) } : {},
  };
}

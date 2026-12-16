import type { TFunction } from "i18next";
import { FREE_SHOP_MONTHLY_BOOKINGS, HEVINI_PERK, K_ANONYMITY, type BillingInterval, type PlanFeatureKey } from "@shared/tiers";
import enPricing from "@/i18n/locales/en/pricing.json";

/**
 * Every plan feature key in shared/tiers must have English text under `feat.` in
 * pricing.json: this line stops the build if one is missing, so a tiers change
 * can't quietly show a raw key. (The other languages are checked by key-set.)
 */
const FEAT: Record<Exclude<PlanFeatureKey, "perk">, string> = enPricing.feat;
void FEAT;

export const perkShort = (t: TFunction) => t("perk.short", { amount: HEVINI_PERK.member.amount, shop: HEVINI_PERK.shopName, min: HEVINI_PERK.member.minOrder });

/** One plan feature line in the reader's language, from its stable key in shared/tiers. */
export function planFeatureText(key: PlanFeatureKey, t: TFunction): string {
  if (key === "perk") return perkShort(t);
  return t(`feat.${key}`, { count: FREE_SHOP_MONTHLY_BOOKINGS, k: K_ANONYMITY });
}

export type Buyable = "pro" | "club" | "lifetime";

/** Opening this page signed in goes straight to payment, so a new member doesn't have to find the button again. */
export const buyPath = (plan: Buyable, interval: BillingInterval = "year") => `/pricing?buy=${plan}${interval === "month" ? "&interval=month" : ""}`;

/** What `buyPath` asked for, or null. */
export function readBuy(search: string): { plan: Buyable; interval: BillingInterval } | null {
  const p = new URLSearchParams(search);
  const plan = p.get("buy");
  return plan === "pro" || plan === "club" || plan === "lifetime" ? { plan, interval: p.get("interval") === "month" ? "month" : "year" } : null;
}

import type { RoughRestring } from "@shared/reminders";

/** The rough answers to "When did you last restring it?", in the order they're shown. */
export const ROUGH_CHIPS: { v: RoughRestring; key: string }[] = [
  { v: "this_month", key: "rough.thisMonth" },
  { v: "one_to_three_months", key: "rough.oneToThree" },
  { v: "longer", key: "rough.longer" },
];

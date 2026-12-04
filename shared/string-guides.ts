/**
 * "Best tennis strings for …" guides (/strings/best/:topic). Ranked by 10IS's
 * own ratings in the catalogue, never by brand, plan or affiliate commission.
 * Shared so the page and the server's structured data list exactly the same strings.
 */

export type GuideKey = "comfort" | "spin" | "control" | "durability" | "power";

export interface GuideString {
  id: number;
  brandName: string;
  model: string;
  family: string;
  comfort: number | null;
  spin: number | null;
  control: number | null;
  power: number | null;
  durability: number | null;
}

export interface Guide {
  slug: string;
  key: GuideKey;
  title: string;
  h1: string;
  intro: string;
  tip: string;
}

export const GUIDES: Guide[] = [
  {
    slug: "arm-comfort",
    key: "comfort",
    title: "Best tennis strings for tennis elbow and arm comfort",
    h1: "Best strings for a sore arm",
    intro:
      "If your elbow, wrist or shoulder hurts, the string is one of the cheapest things to change. Soft strings (natural gut and multifilament) stretch more on impact and send less shock into your arm than stiff polyester.",
    tip: "Pair a soft string with a lower tension, around the bottom of your racket's range.",
  },
  {
    slug: "spin",
    key: "spin",
    title: "Best tennis strings for spin",
    h1: "Best strings for spin",
    intro:
      "Spin comes from the main strings sliding and snapping back as you brush up the ball. Slick, shaped polyester strings (octagonal, square, twisted) do that best, especially in an open pattern like 16x19.",
    tip: "Spin strings are usually polyester: string them a few pounds lower and restring often, as they go dead after about 20 hours.",
  },
  {
    slug: "control",
    key: "control",
    title: "Best tennis strings for control",
    h1: "Best strings for control",
    intro:
      "Control strings are firmer: they stretch less, so the ball leaves the racket on a more predictable line. Most control strings are stiff polyesters, which suit players with full, fast swings.",
    tip: "If the ball is flying long, try a control string or add 2 lbs before changing racket.",
  },
  {
    slug: "durability",
    key: "durability",
    title: "Most durable tennis strings",
    h1: "Most durable strings",
    intro:
      "If you break strings often, a thicker gauge (15L or 16) and a firm polyester will last the longest. Durability and feel trade off: the toughest strings are rarely the softest.",
    tip: "Going from a 17 to a 16 gauge alone often adds noticeably to string life.",
  },
  {
    slug: "power",
    key: "power",
    title: "Best tennis strings for power",
    h1: "Best strings for power",
    intro:
      "Elastic strings (natural gut and multifilament) stretch more and return more energy to the ball, so they give free depth with a shorter, slower swing. They are also the most comfortable.",
    tip: "Lower tension adds even more power. Soft strings last about 40 hours of play.",
  },
];

export const guideBySlug = (slug: string) => GUIDES.find((g) => g.slug === slug) ?? null;

/** Top strings for a guide: by that rating, then comfort, then name. Unrated strings are left out. */
export function rankForGuide<T extends GuideString>(list: T[], key: GuideKey, limit = 10): T[] {
  return list
    .filter((s) => s[key] != null)
    .sort((a, b) => (b[key]! - a[key]!) || ((b.comfort ?? 0) - (a.comfort ?? 0)) || `${a.brandName} ${a.model}`.localeCompare(`${b.brandName} ${b.model}`))
    .slice(0, limit);
}

export function guideFaq(g: Guide, top: GuideString[]): Array<{ q: string; a: string }> {
  const names = top.slice(0, 3).map((s) => `${s.brandName} ${s.model}`);
  return [
    ...(names.length ? [{ q: `${g.title.replace(/^Best|^Most/, (m) => (m === "Most" ? "What are the most" : "What are the best"))}?`, a: `By 10IS ratings: ${names.join(", ")}. ${g.tip}` }] : []),
    { q: "How are these strings ranked?", a: "By 10IS's own ratings for each quality, from 1 to 10. Ties go to the more comfortable string, then alphabetical order. Brands can't pay to be listed or to move up." },
  ];
}

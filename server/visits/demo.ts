import { eq, like, sql } from "drizzle-orm";
import { planEvents, sitePageViews, siteVisits, users } from "@shared/schema";
import { db } from "../db";
import { sourceKey } from "./record";

/** Preview only (SEED_DEMO=1): about two months of made-up visits, so Admin → Visitors has something to show. */

const DAY = 86_400_000;
export const resetDemoVisits = () => db.delete(siteVisits).where(like(siteVisits.visitorKey, "demo-%"));

type Weighted<T> = Array<[T, number]>;
const SOURCES: Weighted<[type: string, source: string, detail: string | null]> = [
  [["direct", "Typed in or unknown", null], 34], [["search", "Google", null], 24], [["social", "Instagram", null], 11], [["social", "Reddit", null], 7],
  [["site", "hevini.com", null], 6], [["link", "bio-link", "instagram · social"], 8], [["link", "string-check", "newsletter · email"], 4],
  [["search", "Bing", null], 3], [["search", "DuckDuckGo", null], 2], [["site", "chatgpt.com", null], 3], [["social", "YouTube", null], 2], [["site", "talktennis.example", null], 2],
];
const COUNTRIES: Weighted<string | null> = [["US", 62], ["GB", 9], ["CA", 7], ["AU", 4], ["ES", 4], ["DE", 3], ["IN", 3], ["FR", 2], ["BR", 2], ["JP", 1], [null, 3]];
const DEVICES: Weighted<[device: string, browser: string]> = [[["phone", "Safari"], 40], [["phone", "Instagram app"], 9], [["phone", "Chrome"], 18], [["phone", "Samsung Internet"], 3], [["computer", "Chrome"], 17], [["computer", "Safari"], 8], [["computer", "Edge"], 3], [["tablet", "Safari"], 3]];
const LANDINGS: Weighted<string> = [["home", 46], ["racket", 17], ["setup", 11], ["string", 7], ["tension-tool", 6], ["city", 5], ["stringers", 4], ["string-guide", 4]];
const NEXT: Weighted<string> = [["rackets", 9], ["racket", 9], ["pricing", 7], ["stringers", 8], ["home", 6], ["string", 5], ["how-we-rank", 2], ["about", 2]];

export async function seedDemoVisits(now = Date.now()): Promise<void> {
  let s = 77;
  const rand = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const pick = <T,>(list: Weighted<T>): T => {
    let n = rand() * list.reduce((a, [, w]) => a + w, 0);
    return (list.find(([, w]) => (n -= w) < 0) ?? list[0])[0];
  };
  const visits: Array<typeof siteVisits.$inferInsert> = [];
  const pagesOf: string[][] = [];
  const joined: Array<(typeof visits)[number]> = [];

  for (let d = 66; d >= 0; d--) {
    const midnight = Math.floor(now / DAY) * DAY - d * DAY;
    const people = Math.round(24 + (66 - d) * 0.35 + rand() * 14);
    for (let p = 0; p < people; p++) {
      const start = midnight + rand() * DAY;
      const left = rand();
      const [sourceType, source, sourceDetail] = pick(SOURCES);
      const [device, browser] = pick(DEVICES);
      const country = pick(COUNTRIES);
      const signedIn = rand() < 0.05;
      const landing = signedIn ? "bag" : pick(LANDINGS);
      const pages = [landing];
      if (left > 0.47) for (let k = 0; k < 1 + Math.floor(rand() * 4); k++) pages.push(pick(NEXT));
      const started = !signedIn && (landing === "setup" ? true : pages.length > 1 && rand() < 0.5);
      if (started && landing !== "setup") pages.push("setup");
      const done = started && rand() < 0.55;
      if (done) pages.push("result");
      const signedUp = !signedIn && (done ? rand() < 0.16 : pages.length > 2 && rand() < 0.02);
      if (signedUp) pages.push("signup", "bag");
      const seconds = Math.round(pages.length === 1 ? 4 + rand() * 40 : pages.length * (14 + rand() * 50));
      if (start + seconds * 1000 > now) continue;
      const excluded = rand() < 0.07 ? "bot" : rand() < 0.02 ? "team" : null;
      const v = {
        visitorKey: `demo-${d}-${p}`, startedAt: new Date(start), lastSeenAt: new Date(start + seconds * 1000), sourceType, source, sourceDetail, country, device, browser,
        landingPage: landing, exitPage: pages[pages.length - 1], pageViews: pages.length, seconds, signedIn, setupStarted: started, setupDone: done, signedUp, excluded,
      };
      visits.push(v);
      pagesOf.push(pages);
      if (signedUp && !excluded) joined.push(v);
    }
  }
  for (let i = 0; i < visits.length; i += 400) {
    const ids = await db.insert(siteVisits).values(visits.slice(i, i + 400)).returning({ id: siteVisits.id });
    await db.insert(sitePageViews).values(ids.flatMap(({ id }, k) => pagesOf[i + k].map((page) => ({ visitId: id, page, createdAt: visits[i + k].startedAt }))));
  }
  // Give the newest demo players the matching sources, some of them paying.
  const payers = (await db.selectDistinct({ id: planEvents.userId }).from(planEvents).where(sql`${planEvents.subjectType} = 'user' and ${planEvents.toPlan} <> 'free'`)).map((x) => x.id!).filter(Boolean);
  const pool = await db.select({ id: users.id }).from(users).where(like(users.email, "fan%@example.com"));
  const paying = new Set(payers);
  const free = pool.filter((u) => !paying.has(u.id));
  const paid = pool.filter((u) => paying.has(u.id));
  for (const v of joined) {
    const u = (rand() < 0.15 ? paid : free).pop();
    if (u) await db.update(users).set({ signupVisit: { day: v.startedAt.toISOString().slice(0, 10), source: sourceKey(v as never), setup: !!v.setupDone } }).where(eq(users.id, u.id));
  }
}

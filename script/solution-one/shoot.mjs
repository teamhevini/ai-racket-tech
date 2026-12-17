/**
 * Pictures of every screen that shows the Solution 1, phone and computer, day and night:
 *   PW=/path/to/node_modules node script/solution-one/shoot.mjs [--only front,racket] [--base http://localhost:5020]
 * Needs Playwright and sharp, and the app on a throwaway database with SEED_DEMO=1. Nothing leaves this computer:
 * requests to anywhere but the local app are blocked.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const req = createRequire(path.join(process.env.PW ?? path.resolve("node_modules"), "x.js"));
const { chromium } = req("playwright");
const sharp = req("sharp");
const BASE = arg("base", "http://localhost:5020"), OUT = arg("out", "docs/design/solution-one-3d"), ONLY = arg("only", "").split(",").filter(Boolean);
fs.mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu"] });
const json = async (r) => (r.ok() ? r.json() : Promise.reject(new Error(`${r.url()} ${r.status()} ${await r.text()}`)));

// A made-up member who plays with a Solution 1
const member = await browser.newContext();
const who = { email: "solution-one@example.com", password: "demo-tennis-2026", firstName: "Alex", lastName: "Kim" };
let r = await member.request.post(`${BASE}/api/auth/login`, { data: who });
if (!r.ok()) r = await member.request.post(`${BASE}/api/auth/signup`, { data: who });
await json(r);
const rackets = await json(await member.request.get(`${BASE}/api/rackets/search?q=solution`));
const ours = rackets.find((x) => x.brand === "Hevini").id;
const blade = (await json(await member.request.get(`${BASE}/api/rackets/search?q=blade%2098`)))[0].id;
let bag = await json(await member.request.get(`${BASE}/api/bag`));
if (!bag.rackets.length) {
  const made = await json(await member.request.post(`${BASE}/api/bag/rackets`, { data: { racketId: ours, nickname: "Match racket", brand: "Hevini", model: "Solution 1", headSize: "97", stringPattern: "16x19" } }));
  const id = made.id ?? made.racket?.id;
  await member.request.post(`${BASE}/api/bag/rackets/${id}/jobs`, { data: { strungAt: new Date(Date.now() - 20 * 864e5).toISOString(), mains: "Poly", tensionMains: 52, tensionCrosses: 50 } });
}
const run = await json(await member.request.post(`${BASE}/api/recommend`, { data: { racketId: ours, level: "intermediate", playstyle: "baseliner", goals: ["spin"], swingSpeed: "medium", injuryRisk: "none", frequency: "3-4", experience: "5-10", spin: "heavy", feel: "muted", preferredType: "hybrid" } }));
const state = await member.storageState();

const leather = (p) => p.getByRole("radio", { name: "Leather grip" }).evaluate((e) => e.click()); // a real click would scroll the page first
const to = (sel) => (p) => p.locator(sel).first().evaluate((e) => window.scrollTo({ top: e.getBoundingClientRect().top + window.scrollY - 110 }));
const SCREENS = [
  { id: "front-1-white-overgrip", path: "/" },
  { id: "front-2-leather-grip", path: "/", go: leather },
  { id: "front-3-up-close", path: "/", go: (p) => p.getByRole("button", { name: "Look closer" }).click() },
  { id: "front-4-short-scroll", path: "/", go: (p) => p.evaluate(() => window.scrollTo({ top: innerHeight * 0.45 })) },
  { id: "front-5-restring-tool", path: "/", go: (p) => p.locator("#front-title ~ div button").filter({ hasText: "Find my strings" }).click() },
  { id: "front-6-reminders", path: "/", go: to("h2:has-text(\"We'll tell you\")") },
  { id: "racket-page", path: `/rackets/${ours}-hevini-solution-1` },
  { id: "compare", path: `/rackets/compare?ids=${ours},${blade}`, go: to("#in3d") },
  { id: "setup-answer", path: `/recommendation/${run.runId}`, in: true },
  { id: "home-loading", path: "/", in: true, hold: /\/api\/bag$/ },
  { id: "home", path: "/", in: true },
  { id: "home-no-racket", path: "/", in: true, empty: true },
  { id: "bag", path: "/bag", in: true },
  { id: "setup-loading", path: `/setup?racketId=${ours}&start=2`, in: true, thinking: true },
];
const SIZES = [{ n: "phone", width: 390, height: 844 }, { n: "computer", width: 1440, height: 900 }];

for (const s of SCREENS.filter((x) => !ONLY.length || ONLY.some((o) => x.id.startsWith(o))))
  for (const z of SIZES)
    for (const mode of ["day", "night"]) {
      const phone = z.n === "phone";
      const c = await browser.newContext({ viewport: { width: z.width, height: z.height }, deviceScaleFactor: phone ? 2 : 1.5, isMobile: phone, hasTouch: phone, storageState: s.in ? state : undefined, timezoneId: "America/New_York", locale: "en-US" });
      await c.route("**/*", (route) => {
        const u = new URL(route.request().url());
        if (u.hostname !== "localhost" && u.protocol.startsWith("http")) return route.abort();
        if (s.hold?.test(u.pathname)) return; // never answers
        if (s.thinking && u.pathname === "/api/recommend") return;
        if (s.empty && u.pathname === "/api/bag") return route.fulfill({ json: { ...bag, rackets: [] } });
        return route.continue();
      });
      await c.addInitScript((t) => localStorage.setItem("10is-theme", t), mode === "day" ? "light" : "dark");
      const p = await c.newPage();
      p.on("pageerror", (e) => console.log("  page error:", e.message));
      p.on("console", (m) => /three|webgl|react|content security/i.test(m.text()) && m.type() !== "log" && !/worker|devtools/i.test(m.text()) && console.log("  console:", m.text().slice(0, 200)));
      await p.goto(BASE + s.path, { waitUntil: "domcontentloaded" });
      await p.waitForTimeout(2000);
      if (s.thinking) {
        // Skip through the questions; the answer never comes, so the waiting screen stays.
        for (let i = 0; i < 14 && !(await p.locator("main [aria-busy=true]").count()); i++) {
          const next = p.locator("main button").filter({ hasText: /^(Next|Skip|See|Get|Build|Find|Show)/ }).last();
          if ((await next.count()) && (await next.isEnabled())) await next.click();
          else await p.locator("main section button, main [role=radio], main button[aria-pressed]").first().click();
          await p.waitForTimeout(350);
        }
      }
      if (s.go) await s.go(p);
      await p.waitForTimeout(s.go ? 5500 : 4500);
      const f = path.join(OUT, `${s.id}-${z.n}-${mode}.webp`);
      await sharp(await p.screenshot()).webp({ quality: 86 }).toFile(f);
      console.log(path.basename(f));
      await c.close();
    }
await browser.close();

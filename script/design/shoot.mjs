/**
 * Takes the gallery pictures from the running app. Needs Playwright (not a project dependency):
 *   PW=/path/to/node_modules node script/design/shoot.mjs --out docs/design/redesign/screens [--only home,bag] [--modes light,dark] [--palette red] [--base http://localhost:5020]
 * The app must be running on a throwaway database with SEED_DEMO=1. Nothing leaves this computer:
 * every request that isn't to the local app is blocked, so analytics never sees these visits.
 */
import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { SCREENS } from "./screens.mjs";

const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const req = createRequire(path.join(process.env.PW ?? path.resolve("node_modules"), "x.js"));
const { chromium } = req("playwright");
const sharp = req("sharp");
const axePath = req.resolve("axe-core/axe.min.js");

const BASE = arg("base", "http://localhost:5020");
const OUT = path.resolve(arg("out", "docs/design/redesign/screens"));
const MODES = arg("modes", "light,dark").split(",");
const ONLY = arg("only", "")?.split(",").filter(Boolean);
const GROUP = arg("group", "")?.split(",").filter(Boolean);
const PALETTE = arg("palette", "");
const WIDTH = Number(arg("width", 390));
const CAP = Number(arg("cap", 3600));
const JOBS = Number(arg("jobs", 4));
const PASSWORD = "demo-tennis-2026"; // the demo seed's own password (server/b2b-seed-data.ts)
const STATE = path.resolve(arg("state", ".data/design-state"));
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(STATE, { recursive: true });

const ACCOUNTS = { player: "player@example.com", free: "free@example.com", stringer: "stringer@example.com", brand: "brand@example.com", retailer: "retailer@example.com", admin: "admin@example.com", fresh: "fresh@example.com", freshshop: "freshshop@example.com" };

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });

async function session(who) {
  const file = path.join(STATE, `${who}.json`);
  if (fs.existsSync(file)) return file;
  const ctx = await browser.newContext();
  if (who !== "guest") {
    const email = ACCOUNTS[who];
    let r = await ctx.request.post(`${BASE}/api/auth/login`, { data: { email, password: PASSWORD } });
    if (!r.ok() && who.startsWith("fresh")) r = await ctx.request.post(`${BASE}/api/auth/signup`, { data: { email, password: PASSWORD, firstName: "Alex", lastName: "Kim" } });
    if (!r.ok()) throw new Error(`${who}: ${r.status()} ${await r.text()}`);
  }
  await ctx.storageState({ path: file });
  await ctx.close();
  return file;
}

/** Ids the paths need: a racket with history, a catalog racket, a string, two setups, a claim link. */
async function ids() {
  const file = path.join(STATE, "ids.json");
  if (fs.existsSync(file)) return JSON.parse(fs.readFileSync(file, "utf8"));
  const as = async (who) => (await browser.newContext({ storageState: await session(who) })).request;
  const json = async (r) => (r.ok() ? r.json() : Promise.reject(new Error(`${r.url()} ${r.status()} ${await r.text()}`)));
  const guest = await as("guest");
  const player = await as("player");
  const rackets = await json(await guest.get(`${BASE}/api/rackets/search`));
  const racket = rackets.find((r) => /Pure Aero 98/.test(r.model)) ?? rackets[0];
  const racket2 = rackets.find((r) => /Blade 98/.test(r.model)) ?? rackets[1];
  const strings = await json(await guest.get(`${BASE}/api/strings`));
  const list = Array.isArray(strings) ? strings : strings.strings;
  const bag = await json(await player.get(`${BASE}/api/bag`));
  const q = { racketId: racket.id, level: "intermediate", playstyle: "baseliner", goals: ["spin", "comfort"], swingSpeed: "medium", injuryRisk: "elbow", frequency: "3-4", experience: "5-10", spin: "heavy", feel: "muted", preferredType: "hybrid", stringHistory: "Babolat RPM Blast", tensionHistory: "54" };
  const run = await json(await guest.post(`${BASE}/api/recommend`, { data: q }));
  const runPlayer = await json(await player.post(`${BASE}/api/recommend`, { data: { ...q, savedRacketId: bag.rackets[0].id } }));
  const stringer = await as("stringer");
  const queue = await json(await stringer.get(`${BASE}/api/shop/queue`));
  const jobs = Array.isArray(queue) ? queue : queue.bookings ?? Object.values(queue).flat();
  const code = JSON.stringify(jobs).match(/"claimCode":"([^"]+)"/)?.[1];
  const admin = await as("admin");
  const users = await json(await admin.get(`${BASE}/api/admin/users`));
  const customer = (Array.isArray(users) ? users : users.users).find((u) => u.email === "player@example.com")?.id ?? 1;
  const out = { racket: racket.id, racket2: racket2.id, string: list.find((s) => s.model === "Ridge Soft")?.id ?? list[0].id, bag: bag.rackets[0].id, run: run.runId, runPlayer: runPlayer.runId, claim: code ?? "nope", customer };
  fs.writeFileSync(file, JSON.stringify(out));
  return out;
}

const ID = await ids();
for (const who of new Set(SCREENS.map((s) => s.who))) await session(who);
const todo = SCREENS.filter((s) => (!ONLY.length || ONLY.includes(s.id)) && (!GROUP.length || GROUP.includes(s.group))).flatMap((s) => MODES.map((mode) => ({ s, mode })));
const report = [];

async function shoot({ s, mode }) {
  const ctx = await browser.newContext({
    storageState: await session(s.who),
    viewport: { width: WIDTH, height: 844 },
    deviceScaleFactor: 2,
    isMobile: WIDTH < 768,
    hasTouch: WIDTH < 768,
    colorScheme: mode,
    reducedMotion: s.hold ? "no-preference" : "reduce",
    timezoneId: "America/New_York",
    locale: "en-US",
  });
  const errors = [];
  await ctx.route("**/*", async (route) => {
    const u = route.request().url();
    if (u.startsWith(BASE) || u.startsWith("data:") || u.startsWith("blob:")) {
      if (s.fail && s.fail.test(u.split("?")[0])) return route.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ message: "Something went wrong on our side. Please try again." }) });
      const made = s.mock?.[new URL(u).pathname]; // made-up answer, for screens that need a real email link or payment
      if (made) {
        const body = structuredClone(made);
        if (body.user === "ME") body.user = await (await ctx.request.get(`${BASE}/api/me`)).json();
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
      }
      if (s.hold && s.hold.test(u.split("?")[0])) return; // never answers
      return route.continue();
    }
    return route.abort();
  });
  await ctx.addInitScript(([m, palette]) => {
    localStorage.setItem("10is-theme", m);
    localStorage.setItem("10is-member", "1");
    localStorage.setItem("10is-analytics", "denied");
    localStorage.setItem("10is-install-dismissed", String(Date.now()));
    if (!palette) return;
    const set = () => document.documentElement && (document.documentElement.dataset.palette = palette);
    set(); // there may be no <html> yet
    document.addEventListener("readystatechange", set);
  }, [mode, PALETTE]);
  const page = await ctx.newPage();
  page.on("pageerror", (e) => errors.push(`pageerror ${e.message}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource|ERR_FAILED/.test(m.text()) && errors.push(m.text().slice(0, 200)));
  const url = BASE + s.path.replace(/\{(\w+)\}/g, (_, k) => ID[k]);
  let failed = null;
  try {
    await page.goto(url, { waitUntil: "load" });
    if (!s.hold) await page.waitForLoadState("networkidle", { timeout: 9000 }).catch(() => {});
    await page.waitForTimeout(s.hold ? 2600 : s.fail ? 8500 : 900); // a failed request is retried before the error shows
    await page.waitForFunction(() => !document.querySelector('main [aria-label="Loading"]'), null, { timeout: 8000 }).catch(() => {});
    if (s.act) await s.act(page).catch((e) => (failed = `act: ${e.message.split("\n")[0]}`));
    // 3D rackets need a moment on a software renderer.
    if (await page.locator("canvas").count()) await page.waitForTimeout(3500);
    let height = 844;
    if (!s.sheet) {
      height = await page.evaluate(() => document.documentElement.scrollHeight);
      height = Math.max(844, Math.min(CAP, height));
      if (height > 844) {
        await page.setViewportSize({ width: WIDTH, height });
        await page.waitForTimeout(600);
        const h2 = await page.evaluate(() => document.documentElement.scrollHeight);
        if (h2 > height && h2 <= CAP) await page.setViewportSize({ width: WIDTH, height: h2 });
      }
    }
    await page.waitForTimeout(400);
    const overflow = await page.evaluate((w) => {
      const root = document.documentElement;
      if (root.scrollWidth <= w + 1 && document.body.scrollWidth <= w + 1) return null;
      return [...document.querySelectorAll("main *")].filter((e) => e.getBoundingClientRect().right > w + 1).slice(0, 3).map((e) => e.className?.toString().slice(0, 80));
    }, WIDTH);
    await page.addScriptTag({ path: axePath });
    const axe = await page.evaluate(() => window.axe.run(document, { runOnly: ["color-contrast", "button-name", "link-name", "label", "target-size"] }));
    const file = path.join(OUT, `${s.id}-${mode}${PALETTE ? `-${PALETTE}` : ""}.png`);
    const raw = await page.screenshot({ animations: s.hold ? "allow" : "disabled" });
    await sharp(raw).png({ palette: true, quality: 90, compressionLevel: 9, effort: 8 }).toFile(file);
    const issues = axe.violations.flatMap((v) => v.nodes.slice(0, 6).map((n) => ({ rule: v.id, target: n.target.join(" ").slice(0, 120), html: n.html.slice(0, 160), msg: (n.any[0]?.message ?? "").slice(0, 160) })));
    report.push({ id: s.id, mode, height, failed, overflow, errors: errors.slice(0, 3), issues });
  } catch (e) {
    report.push({ id: s.id, mode, failed: e.message.split("\n")[0], errors, issues: [] });
  }
  await ctx.close();
}

let i = 0;
await Promise.all(Array.from({ length: JOBS }, async () => {
  while (i < todo.length) await shoot(todo[i++]);
}));
await browser.close();
report.sort((a, b) => a.id.localeCompare(b.id));
fs.writeFileSync(path.join(STATE, `report-${arg("report", PALETTE || "all")}.json`), JSON.stringify(report, null, 1));
for (const r of report) {
  const bad = [r.failed, r.overflow && `sideways scroll: ${r.overflow}`, ...(r.errors ?? [])].filter(Boolean);
  if (bad.length || r.issues.length) console.log(`${r.id} [${r.mode}] ${bad.join(" | ")}${r.issues.map((x) => `\n    ${x.rule}: ${x.target}  ${x.msg}`).join("")}`);
}
console.log(`${report.length} pictures, ${report.filter((r) => r.failed).length} failed, ${report.reduce((n, r) => n + r.issues.length, 0)} accessibility issues`);

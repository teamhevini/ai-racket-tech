/**
 * Records the gallery's motion clips from the running app (Playwright + ffmpeg):
 *   PW=/path/to/node_modules node script/design/clips.mjs [--only number,shake] [--out docs/design/redesign/motion]
 * Run shoot.mjs once first: it signs the demo accounts in and finds the ids.
 */
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const req = createRequire(path.join(process.env.PW ?? path.resolve("node_modules"), "x.js"));
const { chromium } = req("playwright");
const BASE = arg("base", "http://localhost:5020");
const OUT = path.resolve(arg("out", "docs/design/redesign/motion"));
const STATE = path.resolve(arg("state", ".data/design-state"));
const ONLY = arg("only", "").split(",").filter(Boolean);
const ID = JSON.parse(fs.readFileSync(path.join(STATE, "ids.json"), "utf8"));
fs.mkdirSync(OUT, { recursive: true });
const wait = (p, ms) => p.waitForTimeout(ms);

/** who, path, `before` runs off camera, `go` is recorded. */
const CLIPS = {
  number: { who: "player", path: "/bag", flat: true, go: async (p) => {
    await p.locator("nav a[href='/']").last().click({ force: true });
    await p.locator(".pop-digit").first().waitFor({ timeout: 20000 });
    await wait(p, 1800);
  } },
  setup: { who: "guest", path: "/setup", go: async (p) => {
    await wait(p, 500);
    for (const [re, next] of [[/don.t know/i, true], [/Intermediate/i], [/2.5 years/i], [/baseline/i]]) {
      await p.locator("main section button").filter({ hasText: re }).first().click();
      await wait(p, 500);
      if (next) await p.locator("main button").filter({ hasText: /^Next/ }).first().click();
      await wait(p, 900);
    }
  } },
  shake: { who: "guest", path: "/login", before: async (p) => {
    await p.locator("input[type=email]").fill("player@example.com");
    await p.locator("input[type=password]").fill("wrong-password");
  }, go: async (p) => {
    await wait(p, 400);
    await p.locator("main form button[type=submit]").click();
    await wait(p, 2200);
  } },
  clear: { who: "guest", path: "/rackets", before: async (p) => {
    await p.locator("main input").first().fill("Blade 98");
    await wait(p, 1200);
  }, go: async (p) => {
    await wait(p, 500);
    await p.getByRole("button", { name: /^clear/i }).first().click();
    await wait(p, 1600);
  } },
  sheet: { who: "player", path: "/shops/baseline-stringworks", go: async (p) => {
    await wait(p, 400);
    await p.locator("main").getByRole("button", { name: /book/i }).first().click();
    await wait(p, 2000);
  } },
  tilt: { who: "guest", path: "/rackets", mouse: true, before: async (p) => {
    await p.locator("main [data-tilt]").first().evaluate((e) => window.scrollTo(0, e.getBoundingClientRect().top + scrollY - 190));
    await wait(p, 500);
  }, go: async (p) => {
    const b = await p.locator("main [data-tilt]").first().boundingBox();
    for (let i = 0; i <= 70; i++) {
      await p.mouse.move(b.x + b.width * (0.5 + 0.44 * Math.cos(i / 8)), b.y + b.height * (0.5 + 0.44 * Math.sin(i / 8)));
      await wait(p, 30);
    }
    await p.mouse.move(5, 5);
    await wait(p, 700);
  } },
};

const browser = await chromium.launch({ args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
for (const [id, c] of Object.entries(CLIPS)) {
  if (ONLY.length && !ONLY.includes(id)) continue;
  const ctx = await browser.newContext({ storageState: path.join(STATE, `${c.who}.json`), viewport: { width: 390, height: 700 }, deviceScaleFactor: 2, isMobile: !c.mouse, hasTouch: !c.mouse, colorScheme: "light", reducedMotion: "no-preference", locale: "en-US", timezoneId: "America/New_York" });
  await ctx.route("**/*", (r) => (/^(data|blob):/.test(r.request().url()) || r.request().url().startsWith(BASE) ? r.continue() : r.abort()));
  await ctx.addInitScript(() => {
    localStorage.setItem("10is-theme", "light");
    localStorage.setItem("10is-member", "1");
    localStorage.setItem("10is-analytics", "denied");
    localStorage.setItem("10is-install-dismissed", String(Date.now()));
  });
  // Without a graphics chip the 3D racket freezes the recording, so this clip keeps the line drawing.
  if (c.flat) await ctx.addInitScript(() => { HTMLCanvasElement.prototype.getContext = () => null; });
  const page = await ctx.newPage();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "clip-"));
  try {
    await page.goto(BASE + c.path.replace(/\{(\w+)\}/g, (_, k) => ID[k]), { waitUntil: "load" });
    await page.waitForLoadState("networkidle", { timeout: 9000 }).catch(() => {});
    await wait(page, 900);
    await c.before?.(page);
    const cdp = await ctx.newCDPSession(page);
    const frames = [];
    cdp.on("Page.screencastFrame", ({ data, metadata, sessionId }) => {
      const f = path.join(dir, `${String(frames.length).padStart(4, "0")}.jpg`);
      fs.writeFileSync(f, Buffer.from(data, "base64"));
      frames.push({ f, t: metadata.timestamp });
      cdp.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    });
    await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 780, maxHeight: 1400 });
    await c.go(page);
    await cdp.send("Page.stopScreencast");
    const list = path.join(dir, "list.txt");
    fs.writeFileSync(list, frames.map((x, i) => `file '${x.f}'\nduration ${Math.max(0.01, (frames[i + 1]?.t ?? x.t + 0.9) - x.t).toFixed(3)}`).join("\n") + `\nfile '${frames.at(-1).f}'\n`);
    execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list, "-vf", "fps=30,scale=780:1400:force_original_aspect_ratio=decrease,pad=780:1400,format=yuv420p", "-c:v", "libx264", "-crf", "24", "-preset", "slow", "-movflags", "+faststart", "-an", path.join(OUT, `${id}.mp4`)]);
    console.log(`${id}: ${frames.length} frames, ${Math.round(fs.statSync(path.join(OUT, `${id}.mp4`)).size / 1024)} KB`);
  } catch (e) {
    console.log(`${id} FAILED ${e.message.split("\n")[0]}`);
  }
  fs.rmSync(dir, { recursive: true, force: true });
  await ctx.close();
}
await browser.close();

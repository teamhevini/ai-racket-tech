/**
 * A short phone recording of someone spinning, zooming and changing the grip on the front page:
 *   PW=/path/to/node_modules node script/solution-one/record.mjs [--base http://localhost:5020]
 * Needs Playwright and ffmpeg. The page's clock moves one video frame at a time, so the film is smooth on a busy
 * computer; it shows how the movement looks, not how fast a phone draws it.
 */
import { createRequire } from "node:module";
import { spawn } from "node:child_process";
import path from "node:path";
const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const { chromium } = createRequire(path.join(process.env.PW ?? path.resolve("node_modules"), "x.js"))("playwright");
const OUT = arg("out", "docs/design/solution-one-3d/spin-it.mp4"), FPS = 30;

const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu"] });
const c = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
await c.route((u) => u.hostname !== "localhost", (r) => r.abort());
await c.addInitScript(() => {
  localStorage.setItem("10is-theme", "light");
  const raf = requestAnimationFrame.bind(window), caf = cancelAnimationFrame.bind(window), now = performance.now.bind(performance);
  let at = null, id = 1e6, queue = new Map();
  performance.now = () => at ?? now();
  window.requestAnimationFrame = (f) => (at === null ? raf(f) : (queue.set(++id, f), id));
  window.cancelAnimationFrame = (i) => (queue.delete(i) ? undefined : caf(i));
  window.hold = () => void (at = now());
  window.tick = (ms) => {
    at += ms;
    const q = queue;
    queue = new Map();
    q.forEach((f) => f(at));
  };
});
const p = await c.newPage();
await p.goto(arg("base", "http://localhost:5020") + "/", { waitUntil: "domcontentloaded" });
await p.getByRole("button", { name: "Look closer" }).waitFor({ timeout: 60000 });
await p.waitForTimeout(6000);
await p.evaluate(() => {
  const d = (window.dots = [0, 1].map(() => document.body.appendChild(document.createElement("div"))));
  d.forEach((e) => (e.style.cssText = "position:fixed;left:0;top:0;width:44px;height:44px;margin:-22px;border-radius:50%;background:#8888;border:1px solid #fff9;z-index:999;pointer-events:none;opacity:0"));
  window.hold();
});

const film = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "mjpeg", "-i", "-", "-vf", "format=yuv420p", "-c:v", "libx264", "-crf", "22", "-preset", "slow", "-movflags", "+faststart", OUT], { stdio: ["pipe", "inherit", "inherit"] });
const cdp = await c.newCDPSession(p);
const touch = async (type, pts) => {
  await cdp.send("Input.dispatchTouchEvent", { type, touchPoints: pts.map(([x, y], id) => ({ x, y, id })) });
  await p.evaluate((pts) => window.dots.forEach((e, i) => { e.style.opacity = pts[i] ? 1 : 0; if (pts[i]) e.style.transform = `translate(${pts[i][0]}px,${pts[i][1]}px)`; }), pts);
};
const frame = async () => {
  await p.evaluate((ms) => window.tick(ms), 1000 / FPS);
  const jpg = await p.screenshot({ type: "jpeg", quality: 92 });
  if (!film.stdin.write(jpg)) await new Promise((ok) => film.stdin.once("drain", ok));
};
const rest = async (s) => { for (let i = 0; i < s * FPS; i++) await frame(); };
const ease = (k) => k * k * (3 - 2 * k);
/** Fingers move from one place to another over some seconds. */
const move = async (from, to, s) => {
  await touch("touchStart", from);
  const n = Math.round(s * FPS);
  for (let i = 1; i <= n; i++) {
    await touch("touchMove", from.map(([x, y], f) => [x + (to[f][0] - x) * ease(i / n), y + (to[f][1] - y) * ease(i / n)]));
    await frame();
  }
  await touch("touchEnd", []);
};
const tap = async (x, y) => { await touch("touchStart", [[x, y]]); await frame(); await frame(); await frame(); await touch("touchEnd", []); };
const middle = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };

await rest(0.8);
await move([[90, 400]], [[320, 385]], 0.8);
await rest(1.4);
await move([[310, 400]], [[70, 430]], 0.7);
await rest(1.6);
await tap(225, 290); // the strings
await rest(1.2);
await tap(...(await middle(p.getByRole("radio", { name: "Leather grip" }))));
await rest(2.6);
await move([[185, 400], [215, 400]], [[95, 400], [305, 400]], 0.7);
await rest(0.8);
await move([[120, 420]], [[260, 420]], 1);
await rest(1.2);
await tap(...(await middle(p.getByRole("button", { name: "Show the whole racket" }))));
await rest(1.2);
await tap(...(await middle(p.getByRole("radio", { name: "White overgrip" }))));
await rest(5); // long enough to drift back to its best side
film.stdin.end();
await new Promise((ok) => film.on("close", ok));
await browser.close();

/**
 * Draws client/public/og.png, the picture shown when someone shares a 10IS link.
 *   PW=/path/to/node_modules node script/design/share-picture.mjs
 * After a change, raise the ?v= number wherever og.png is named: chat apps keep the old picture for its address.
 */
import { createRequire } from "node:module";

const require = createRequire(`${process.env.PW}/`);
const { chromium } = require("playwright");

const lines = (from, to) => Array.from({ length: Math.floor((to - from) / 9) + 1 }, (_, i) => from + i * 9);
const strings = lines(24, 136).map((x) => `M${x} 0V200`).join("") + lines(16, 187).map((y) => `M0 ${y}H160`).join("");
// Same drawing as client/src/components/RacketDrawing.tsx.
const racket = `<svg viewBox="4 8 152 356" fill="none"><clipPath id="c"><ellipse cx="80" cy="102" rx="60" ry="80"/></clipPath>
<path clip-path="url(#c)" d="${strings}" stroke="#C8102E" stroke-width="1.3"/>
<g stroke="#111312"><ellipse cx="80" cy="102" rx="64" ry="84" stroke-width="9"/><path d="M44 168C58 200 70 214 72 246M116 168C102 200 90 214 88 246" stroke-width="9" stroke-linecap="round"/><path d="M80 244V352" stroke-width="19" stroke-linecap="round"/></g></svg>`;

const html = `<!doctype html><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=block">
<style>*{margin:0;box-sizing:border-box}body{width:1200px;height:630px;background:#F6F6F4;color:#111312;font-family:Inter;position:relative;overflow:hidden;padding:60px 80px;-webkit-font-smoothing:antialiased}
.logo{display:flex;align-items:center;gap:18px;font-size:42px;font-weight:700;letter-spacing:-.03em}.logo b{color:#C8102E}.logo svg{width:68px}
h1{font-size:88px;line-height:1.04;letter-spacing:-.045em;margin-top:52px}p{font-size:31px;line-height:1.4;color:#5A5F5C;margin-top:30px;letter-spacing:-.01em}
.card{position:absolute;right:56px;top:56px;width:380px;height:518px;border-radius:56px;background:#fff}.card svg{position:absolute;height:430px;left:70px;top:44px;transform:rotate(16deg)}</style>
<div class="logo"><svg viewBox="0 0 64 64"><rect width="64" height="64" rx="16" fill="#C8102E"/><path fill="#fff" fill-rule="evenodd" d="M9 33c5-11 13-20 23-20 8 0 11 7 15 12 3 4 7 7 9 7-2 9-9 16-18 16-7 0-10-6-14-10-4-3-9-5-15-5Zm13-14a5 5.6 0 1 0 0 11.2A5 5.6 0 1 0 22 19Z"/></svg><span>10<b>IS</b></span></div>
<h1>Find the right<br>strings for<br>your racket</h1><p>Your string and tension in a few quick<br>questions. Free, no account needed.</p>
<div class="card">${racket}</div>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html, { waitUntil: "networkidle" });
await page.evaluate(() => document.fonts.ready);
if (!(await page.evaluate(() => document.fonts.check("700 88px Inter")))) throw new Error("Inter did not load");
await page.screenshot({ path: "client/public/og.png" });
await browser.close();

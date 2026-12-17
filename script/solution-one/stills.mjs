/**
 * Takes the still pictures that stand in for the 3D racket while it loads, from the viewer itself, so the swap can't be seen.
 *   PW=/path/to/node_modules node script/solution-one/stills.mjs [--base http://localhost:5020] [--out client/src/assets/solution-one]
 * Needs Playwright and sharp (not project dependencies) and the dev server running.
 */
import { createRequire } from "node:module";
import path from "node:path";
const arg = (k, d) => (process.argv.includes(`--${k}`) ? process.argv[process.argv.indexOf(`--${k}`) + 1] : d);
const req = createRequire(path.join(process.env.PW ?? path.resolve("node_modules"), "x.js"));
const { chromium } = req("playwright");
const sharp = req("sharp");
const BASE = arg("base", "http://localhost:5020"), OUT = arg("out", "client/src/assets/solution-one"), BG = arg("bg", "");
const H = 1080; // widths below give the same shapes as FRAME in stage.ts

const browser = await chromium.launch({ args: ["--use-angle=metal", "--enable-gpu"] });
const page = await browser.newPage({ deviceScaleFactor: 2 });
page.on("console", (m) => m.type() === "error" && console.log(m.text()));
await page.route((u) => u.hostname !== "localhost", (r) => r.abort());
await page.goto(`${BASE}/privacy`);
for (const [name, grip, upright, W] of [["hero-white", "white", false, 735], ["hero-leather", "leather", false, 735], ["upright-white", "white", true, 450]]) {
  const url = await page.evaluate(async ([grip, upright, w, h]) => {
    const { createStage } = await import("/src/components/solution-one/stage.ts");
    const host = Object.assign(document.createElement("div"), { style: `position:fixed;left:0;top:0;width:${w}px;height:${h}px` });
    document.body.append(host);
    const s = createStage(host, { grip, upright, still: true });
    await s.ready;
    s.draw();
    const png = s.canvas.toDataURL("image/png");
    s.dispose();
    host.remove();
    return png;
  }, [grip, upright, W, H]);
  let img = sharp(Buffer.from(url.split(",")[1], "base64")).resize(W, H);
  if (BG) img = img.flatten({ background: BG });
  const r = BG ? await img.png().toFile(path.join(OUT, `${name}.png`)) : await img.webp({ quality: 72, alphaQuality: 80, effort: 6 }).toFile(path.join(OUT, `${name}.webp`));
  console.log(name, Math.round(r.size / 1024), "KB");
}
await browser.close();

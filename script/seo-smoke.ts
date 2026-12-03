/**
 * Smoke test for the production serving path: the built dist/public/index.html,
 * served through server/static.ts, as Googlebot sees it. Run after `npm run build`:
 *
 *   PGLITE_DIR=memory npx tsx script/seo-smoke.ts
 */
import request from "supertest";
import { createApp } from "../server/app";
import { serveStatic } from "../server/static";

const PAGES = ["/", "/stringers", "/stringers/all", "/rackets", "/rackets/1", "/setup", "/business", "/shop/new", "/pricing", "/no-such-page", "/login", "/sitemap.xml", "/robots.txt", "/manifest.webmanifest"];

async function main() {
  const app = await createApp();
  serveStatic(app);
  let failed = 0;
  for (const p of PAGES) {
    const r = await request(app).get(p).set("User-Agent", "Googlebot/2.1");
    const title = /<title>([^<]*)<\/title>/.exec(r.text)?.[1] ?? "";
    const canonical = /rel="canonical" href="([^"]+)"/.exec(r.text)?.[1] ?? "";
    const robots = /<meta name="robots" content="([^"]+)"/.exec(r.text)?.[1] ?? "";
    const markersLeft = /<!--\/?seo:(head|body)-->/.test(r.text);
    const assets = /<script type="module"[^>]+src="\/assets\//.test(r.text);
    const html = (r.headers["content-type"] ?? "").includes("html");
    if (markersLeft || (html && r.status < 300 && !assets)) failed++;
    console.log(
      [String(r.status).padEnd(4), p.padEnd(22), html ? `${robots.padEnd(40)} ${canonical.padEnd(42)} ${title}` : `${r.headers["content-type"]} ${r.headers.location ?? ""}`, markersLeft ? "MARKERS LEFT" : "", html && r.status < 300 && !assets ? "NO APP BUNDLE" : ""]
        .filter(Boolean)
        .join(" "),
    );
  }
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

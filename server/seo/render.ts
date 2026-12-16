import type { Express, Request, Response, NextFunction } from "express";
import { asc, eq } from "drizzle-orm";
import { db } from "../db";
import { brands, rackets, shops, strings } from "@shared/schema";
import { brandPath, racketPath, shopPath, stringPath } from "@shared/seo-paths";
import { GUIDES } from "@shared/string-guides";
import { SITE, esc, seoFor, type SeoPage } from "./pages";
import { listCities } from "./cities";

/**
 * Server-side SEO for the single-page app. Every HTML request gets the app's
 * index.html with this URL's own head (title, description, canonical, robots,
 * Open Graph, JSON-LD) and its main content as plain HTML, and the right status
 * code (404 for unknown pages, 301 for old URLs).
 */

/** JSON inside <script> must not be able to close the tag. */
const ldJson = (o: object) => JSON.stringify(o).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/&/g, "\\u0026");

const verify = (name: string, token: string | undefined) =>
  token && /^[\w-]{8,120}$/.test(token.trim()) ? `<meta name="${name}" content="${esc(token.trim())}" />` : "";

export function headFor(p: SeoPage, path = ""): string {
  const url = p.canonical ? `${SITE}${p.canonical}` : null;
  const image = p.ogImage ?? `${SITE}/og.png?v=2`;
  return [
    `<title>${esc(p.title)}</title>`,
    `<meta name="description" content="${esc(p.description)}" />`,
    // Which path this head was made for. The client keeps the server's title only on that path
    // (the offline service worker can serve a cached copy of another page).
    `<meta name="x-seo" content="${esc(path)}" />`,
    p.index ? `<meta name="robots" content="index,follow,max-image-preview:large" />` : `<meta name="robots" content="noindex,follow" />`,
    url ? `<link rel="canonical" href="${esc(url)}" />` : "",
    `<meta property="og:site_name" content="10IS" />`,
    `<meta property="og:type" content="${p.ogType ?? "website"}" />`,
    url ? `<meta property="og:url" content="${esc(url)}" />` : "",
    `<meta property="og:title" content="${esc(p.title)}" />`,
    `<meta property="og:description" content="${esc(p.description)}" />`,
    `<meta property="og:image" content="${esc(image)}" />`,
    `<meta property="og:image:width" content="1200" />`,
    `<meta property="og:image:height" content="630" />`,
    `<meta property="og:image:alt" content="${esc(p.title)}" />`,
    `<meta property="og:locale" content="en_US" />`,
    `<meta name="twitter:card" content="summary_large_image" />`,
    `<meta name="twitter:title" content="${esc(p.title)}" />`,
    `<meta name="twitter:description" content="${esc(p.description)}" />`,
    `<meta name="twitter:image" content="${esc(image)}" />`,
    // Search Console / Bing Webmaster ownership: set the token as an env var, no code change needed.
    verify("google-site-verification", process.env.GOOGLE_SITE_VERIFICATION),
    verify("msvalidate.01", process.env.BING_SITE_VERIFICATION),
    ...p.jsonLd.map((o) => `<script type="application/ld+json">${ldJson(o)}</script>`),
  ]
    .filter(Boolean)
    .map((l) => `    ${l}`)
    .join("\n");
}

/** The template as it ships (default head), for when the per-page step can't run. */
const stripSeoMarkers = (t: string) => t.replace("<!--seo:head-->", "").replace("<!--/seo:head-->", "").replace("<!--seo:body-->", "");

export function normalisePath(path: string): string {
  let p = path.length > 1 ? path.replace(/\/+$/, "") : path;
  if (/^\/(stringers\/[A-Za-z]{2}\/[^/]+|[A-Za-z]{2}\/stringers\/[^/]+|shops\/[^/]+)$/.test(p)) p = p.toLowerCase();
  return p;
}

/** Fails loudly at startup if a build step ever strips the markers (every page would silently claim to be the homepage). */
export function assertSeoTemplate(t: string) {
  if (!t.includes("<!--seo:head-->") || !t.includes("<!--/seo:head-->") || !t.includes("<!--seo:body-->")) {
    throw new Error("index.html is missing the <!--seo:...--> markers; per-page SEO would be lost.");
  }
}

export function injectSeo(template: string, p: SeoPage, path = ""): string {
  return template
    .replace(/<!--seo:head-->[\s\S]*?<!--\/seo:head-->/, () => headFor(p, path))
    .replace("<!--seo:body-->", () => p.body);
}

/** Wraps "give me the app's index.html" into a request handler that adds SEO. */
export function seoHtml(template: (req: Request) => Promise<string>) {
  return async (req: Request, res: Response, next: NextFunction) => {
    if (req.method !== "GET" && req.method !== "HEAD") return next();
    // Mounted at "*", so read the path from the original URL (never parsed as a URL: "//host/x" stays a path).
    const rawPath = req.originalUrl.split("?")[0].split("#")[0] || "/";
    if (rawPath.startsWith("/api/")) return next();
    let path: string;
    try {
      path = decodeURIComponent(rawPath);
    } catch {
      path = "/__bad__";
    }
    // One URL per page: no trailing slash, lower-case city and shop addresses.
    const normal = normalisePath(path);
    if (normal !== path && !path.startsWith("//")) {
      const qs = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
      return res.redirect(301, encodeURI(normal) + qs);
    }
    try {
      let page: SeoPage;
      try {
        page = await seoFor(path);
      } catch (err) {
        // Never let a database blip mark the site noindex. People get the working app (it fetches
        // its own data); crawlers get a 503, which tells them to come back, not to drop the page.
        console.error("[seo] failed for", path, err);
        const bot = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|embedly|preview/i.test(req.get("user-agent") ?? "");
        res.setHeader("Retry-After", "120");
        return res
          .status(bot ? 503 : 200)
          .setHeader("Cache-Control", "no-store")
          .type("html")
          .send(stripSeoMarkers(await template(req)));
      }
      if (page.redirect) {
        const qs = req.originalUrl.includes("?") ? req.originalUrl.slice(req.originalUrl.indexOf("?")) : "";
        return res.redirect(301, page.redirect + qs);
      }
      const html = injectSeo(await template(req), page, path);
      res.status(page.status).setHeader("Cache-Control", "no-cache");
      if (!page.index) res.setHeader("X-Robots-Tag", "noindex");
      res.type("html").send(html);
    } catch (err) {
      next(err);
    }
  };
}

// ─── sitemap.xml and robots.txt ─────────────────────────────────────────────

const STATIC_URLS = [
  "/", "/stringers", "/setup", "/rackets", "/rackets/compare", "/strings", ...GUIDES.map((g) => `/strings/best/${g.slug}`), "/tools/string-tension", "/tools/restring-frequency",
  "/shop/new", "/business", "/pricing", "/stringers/all", "/how-we-rank", "/about", "/contact", "/privacy", "/terms",
];

export async function sitemapUrls(): Promise<string[]> {
  const [shopRows, racketRows, stringRows, brandRows, cities] = await Promise.all([
    db.select({ slug: shops.slug, isDemo: shops.isDemo, listed: shops.listed }).from(shops).orderBy(asc(shops.slug)),
    db.select({ id: rackets.id, brand: rackets.brand, model: rackets.model }).from(rackets).orderBy(asc(rackets.id)),
    db.select({ id: strings.id }).from(strings).where(eq(strings.active, true)).orderBy(asc(strings.id)),
    db.select({ id: brands.id, slug: brands.slug, isDemo: brands.isDemo, about: brands.about }).from(brands).orderBy(asc(brands.slug)),
    listCities(),
  ]);
  const brandsWithStrings = new Set(
    (await db.select({ brandId: strings.brandId }).from(strings).where(eq(strings.active, true))).map((r) => r.brandId),
  );
  return [
    ...STATIC_URLS,
    ...cities.map((c) => c.path),
    ...shopRows.filter((s) => !s.isDemo && s.listed).map(shopPath),
    ...racketRows.map(racketPath),
    ...stringRows.map(stringPath),
    ...brandRows.filter((b) => !b.isDemo && (brandsWithStrings.has(b.id) || !!b.about)).map(brandPath),
  ];
}

export function registerSeoFiles(app: Express) {
  app.get("/sitemap.xml", async (_req, res, next) => {
    try {
      const urls = await sitemapUrls();
      const xml =
        `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
        urls.map((u) => `  <url><loc>${esc(`${SITE}${u}`)}</loc></url>`).join("\n") +
        `\n</urlset>\n`;
      res.setHeader("Cache-Control", "public, max-age=3600");
      res.type("application/xml").send(xml);
    } catch (err) {
      next(err);
    }
  });

  app.get("/robots.txt", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.type("text/plain").send(ROBOTS);
  });
}

export const ROBOTS = `User-agent: *
Allow: /
Allow: /shop/new
# Public data the pages load when Google renders them. Never indexed themselves (X-Robots-Tag: noindex).
Allow: /api/rackets/
Allow: /api/strings
Allow: /api/brands
Allow: /api/shops
Allow: /api/stringers/city/
Allow: /api/stringers/world/
Allow: /api/stringers/cities
Allow: /api/auth/me
Allow: /api/company
Disallow: /admin
Disallow: /account
Disallow: /bag
Disallow: /bookings
Disallow: /shop$
Disallow: /shop/
Disallow: /brand$
Disallow: /brand/
Disallow: /payment-success
Disallow: /reset-password
Disallow: /forgot-password
Disallow: /unsubscribe
Disallow: /feedback
Disallow: /r/
Disallow: /api/

Sitemap: ${SITE}/sitemap.xml
`;

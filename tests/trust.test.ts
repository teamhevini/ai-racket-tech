import { afterEach, describe, expect, it } from "vitest";
import fs from "fs";
import path from "path";
import express from "express";
import { getApp, request } from "./helpers";
import { seoHtml } from "../server/seo/render";
import { securityTxt } from "../server/trust";
import { COMPANY_URL, SUPPORT_EMAIL } from "../shared/contact";

/**
 * Trust checks (ScamAdviser, Mozilla Observatory, securityheaders.com) look for
 * security headers, a security contact, and who runs the site and how to reach them.
 */

const TEMPLATE = fs.readFileSync(path.resolve(__dirname, "../client/index.html"), "utf8");
let site: express.Express | null = null;
async function web() {
  if (site) return site;
  const api = await getApp();
  site = express();
  site.use(api);
  site.use("*", seoHtml(async () => TEMPLATE));
  return site;
}
const ld = (html: string) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

afterEach(() => {
  delete process.env.COMPANY_POSTAL_ADDRESS;
});

describe("security headers", () => {
  it("pages and API responses carry HSTS, nosniff, framing, referrer and permissions policies", async () => {
    for (const url of ["/", "/contact", "/api/health", "/robots.txt"]) {
      const r = await request(await web()).get(url);
      expect(r.headers["strict-transport-security"], url).toBe("max-age=63072000; includeSubDomains");
      expect(r.headers["x-content-type-options"], url).toBe("nosniff");
      expect(r.headers["x-frame-options"], url).toBe("DENY");
      expect(r.headers["referrer-policy"], url).toBe("strict-origin-when-cross-origin");
      expect(r.headers["permissions-policy"], url).toContain("camera=()");
      expect(r.headers["permissions-policy"], url).toContain("geolocation=(self)");
      expect(r.headers["cross-origin-opener-policy"], url).toBe("same-origin-allow-popups");
    }
    expect((await request(await getApp()).get("/api/health")).headers["x-powered-by"]).toBeUndefined();
  });

  it("the CSP blocks framing but still allows Stripe, Google Analytics, Umami and Google Fonts", async () => {
    const csp = (await request(await web()).get("/")).headers["content-security-policy"] as string;
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toMatch(/script-src [^;]*https:\/\/js\.stripe\.com/);
    expect(csp).toMatch(/script-src [^;]*https:\/\/www\.googletagmanager\.com/);
    expect(csp).toMatch(/script-src [^;]*umami-production-e10c\.up\.railway\.app/);
    expect(csp).toMatch(/connect-src [^;]*https:\/\/\*\.google-analytics\.com/);
    expect(csp).toMatch(/frame-src [^;]*https:\/\/js\.stripe\.com/);
    expect(csp).toMatch(/style-src [^;]*https:\/\/fonts\.googleapis\.com/);
    expect(csp).toMatch(/font-src [^;]*https:\/\/fonts\.gstatic\.com/);
    expect(csp).toContain("form-action 'self' https://checkout.stripe.com");
  });
});

describe("security.txt", () => {
  it("is served at /.well-known/security.txt (and the legacy path) with a contact and a future expiry", async () => {
    for (const url of ["/.well-known/security.txt", "/security.txt"]) {
      const r = await request(await web()).get(url);
      expect(r.status, url).toBe(200);
      expect(r.headers["content-type"], url).toMatch(/^text\/plain/);
      expect(r.text).toContain(`Contact: mailto:${SUPPORT_EMAIL}`);
      expect(r.text).toContain("Canonical: https://10is.app/.well-known/security.txt");
      const expires = new Date(/^Expires: (.+)$/m.exec(r.text)![1]);
      const days = (expires.getTime() - Date.now()) / 86_400_000;
      // RFC 9116: in the future, and less than a year away.
      expect(days).toBeGreaterThan(30);
      expect(days).toBeLessThan(365);
    }
  });

  it("formats Expires as an RFC 3339 timestamp", () => {
    expect(securityTxt(new Date("2026-12-04T10:00:00Z"))).toContain("Expires: 2027-06-02T00:00:00Z");
  });
});

describe("contact page and company details", () => {
  it("/contact is a real, indexable page linked from every crawlable page", async () => {
    const r = await request(await web()).get("/contact").set("User-Agent", "Googlebot/2.1");
    expect(r.status).toBe(200);
    expect(r.text).toContain('<link rel="canonical" href="https://10is.app/contact"');
    expect(r.text).toMatch(/<meta name="robots" content="index/);
    expect(r.text).toContain(`mailto:${SUPPORT_EMAIL}`);
    expect(r.text).toContain('href="/terms#refunds"');
    expect(ld(r.text).some((o) => o["@type"] === "ContactPage")).toBe(true);
    const home = await request(await web()).get("/");
    expect(home.text).toContain('<a href="/contact">');
    expect((await request(await web()).get("/sitemap.xml")).text).toContain("<loc>https://10is.app/contact</loc>");
  });

  it("the Organization markup has a support contact and points at Hevini's live site", async () => {
    const home = await request(await web()).get("/");
    const org = ld(home.text).find((o) => o["@type"] === "Organization");
    expect(org.contactPoint).toMatchObject({ "@type": "ContactPoint", contactType: "customer support", email: SUPPORT_EMAIL });
    expect(org.parentOrganization).toMatchObject({ name: "Hevini Sporting", url: COMPANY_URL });
    expect(org.sameAs).toEqual([COMPANY_URL]);
    // No made-up address: none is shown until the owner sets one.
    expect(org.parentOrganization.address).toBeUndefined();
    expect(home.text).not.toContain("hevinisporting.com");
  });

  it("shows the postal address only once COMPANY_POSTAL_ADDRESS is set", async () => {
    const before = await request(await web()).get("/api/company");
    expect(before.body).toEqual({ name: "Hevini Sporting", email: SUPPORT_EMAIL, website: COMPANY_URL, postalAddress: null });
    expect(before.headers["x-robots-tag"]).toBe("noindex");

    process.env.COMPANY_POSTAL_ADDRESS = "1 Test Street, Testville";
    expect((await request(await web()).get("/api/company")).body.postalAddress).toBe("1 Test Street, Testville");
    const contact = await request(await web()).get("/contact");
    expect(contact.text).toContain("Postal address: 1 Test Street, Testville");
    const org = ld(contact.text).find((o) => o["@type"] === "Organization");
    expect(org.parentOrganization.address).toBe("1 Test Street, Testville");
  });
});

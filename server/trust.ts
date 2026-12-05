import type { Express, NextFunction, Request, Response } from "express";
import { COMPANY_NAME, COMPANY_URL, SUPPORT_EMAIL } from "@shared/contact";

/**
 * Signals that browsers, security scanners (Mozilla Observatory, securityheaders.com)
 * and site-reputation checks (ScamAdviser and the feeds it reads) look for:
 * strict transport security, clickjacking protection, a locked-down feature policy,
 * a security contact, and who runs the site and how to reach them.
 */

const isProd = process.env.NODE_ENV === "production";

export const CSP = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isProd ? "" : " 'unsafe-eval'"} https://js.stripe.com https://www.googletagmanager.com https://www.google-analytics.com https://umami-production-e10c.up.railway.app`,
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data: https:",
  `connect-src 'self'${isProd ? "" : " ws: wss:"} https://api.stripe.com https://www.googletagmanager.com https://www.google-analytics.com https://*.google-analytics.com https://umami-production-e10c.up.railway.app`,
  "frame-src https://js.stripe.com https://hooks.stripe.com",
  // Nothing embeds 10IS; refusing to be framed stops clickjacking.
  "frame-ancestors 'none'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self' https://checkout.stripe.com",
].join("; ");

/** Location is used by "stringers near me"; payments may use Stripe's payment sheet. Nothing else is needed. */
export const PERMISSIONS_POLICY = [
  "camera=()",
  "microphone=()",
  "geolocation=(self)",
  'payment=(self "https://js.stripe.com")',
  "usb=()",
  "accelerometer=()",
  "gyroscope=()",
  "magnetometer=()",
].join(", ");

export function securityHeaders(_req: Request, res: Response, next: NextFunction) {
  res.setHeader("Content-Security-Policy", CSP);
  // Browsers ignore HSTS over plain HTTP, so local development is unaffected. Two years, every subdomain.
  res.setHeader("Strict-Transport-Security", "max-age=63072000; includeSubDomains");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", PERMISSIONS_POLICY);
  // Keeps other sites' windows from scripting ours; popups (Stripe, share sheets) still work.
  res.setHeader("Cross-Origin-Opener-Policy", "same-origin-allow-popups");
  next();
}

/** RFC 9116. Expires must be less than a year out, so it rolls forward and never goes stale. */
export function securityTxt(now = new Date()) {
  const expires = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 180));
  return [
    `Contact: mailto:${SUPPORT_EMAIL}`,
    `Expires: ${expires.toISOString().replace(/\.\d{3}Z$/, "Z")}`,
    "Preferred-Languages: en",
    "Canonical: https://10is.app/.well-known/security.txt",
    "Policy: https://10is.app/contact",
    "",
  ].join("\n");
}

/** Who runs 10IS. The postal address only appears once the owner sets COMPANY_POSTAL_ADDRESS (also used in emails). */
export function companyInfo() {
  return {
    name: COMPANY_NAME,
    email: SUPPORT_EMAIL,
    website: COMPANY_URL,
    postalAddress: process.env.COMPANY_POSTAL_ADDRESS?.trim() || null,
  };
}

export function registerTrustRoutes(app: Express) {
  const sendSecurityTxt = (_req: Request, res: Response) => {
    res.setHeader("Cache-Control", "public, max-age=86400");
    res.type("text/plain").send(securityTxt());
  };
  app.get("/.well-known/security.txt", sendSecurityTxt);
  app.get("/security.txt", sendSecurityTxt);
  app.get("/api/company", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=3600");
    res.setHeader("X-Robots-Tag", "noindex");
    res.json(companyInfo());
  });
}

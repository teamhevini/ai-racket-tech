import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "../db";
import { bookings, brands, rackets, retailOffers, shops, stringSignals, strings, type Shop } from "@shared/schema";
import { brandPath, cityPath, leadingId, racketPath, shopPath, stringPath } from "@shared/seo-paths";
import { racketFaq, racketSpecs, racketTension } from "@shared/racket-faq";
import { FREE_SHOP_MONTHLY_BOOKINGS, K_ANONYMITY, PLANS } from "@shared/tiers";
import { CITY_RADIUS_MILES, cityFacts, cityPage, listCities, worldCityPage, type CityPage } from "./cities";
import { cityFaq, priceShort, usdShort as usd } from "@shared/city-faq";
import { BUSINESS_FAQ } from "@shared/business-faq";
import { GUIDES, guideBySlug, guideFaq, rankForGuide } from "@shared/string-guides";
import { FREQUENCY_FAQ, TENSION_FAQ } from "@shared/tools";
import { companyInfo } from "../trust";
import { catalogProfiles } from "../racket-profiles";
import { distanceUnitFor, milesToKm } from "@shared/countries";

/**
 * What search engines (and link previews) get for each URL, before any JavaScript:
 * its own title, description, canonical, robots rule, structured data, and the
 * page's main text and links as plain HTML. The React app replaces that HTML on load.
 */

export const SITE = "https://10is.app";
export const SITE_NAME = "10IS";
const ORG_ID = `${SITE}/#org`;

export interface SeoPage {
  status: number;
  title: string;
  description: string;
  /** Path only; null for pages that shouldn't claim one (noindex). */
  canonical: string | null;
  index: boolean;
  /** Permanent redirect instead of a page (e.g. /rackets/12 → /rackets/12-babolat-pure-aero). */
  redirect?: string;
  ogType?: "website" | "article" | "product" | "profile";
  ogImage?: string;
  jsonLd: object[];
  /** Plain, crawlable HTML for inside #root. Already escaped. */
  body: string;
}

// ─── Small helpers ──────────────────────────────────────────────────────────

export const esc = (s: unknown) =>
  String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const turnaround = (h: number) => (h <= 24 ? "next day" : `${Math.round(h / 24)} days`);
const clip = (s: string, n: number) => (s.length <= n ? s : `${s.slice(0, n - 1).replace(/\s+\S*$/, "")}…`);
const a = (href: string, text: string) => `<a href="${esc(href)}">${esc(text)}</a>`;
const ul = (items: string[]) => (items.length ? `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>` : "");
const shell = (inner: string) => `<div class="seo-ssr mx-auto w-full max-w-6xl px-4 pt-10 sm:px-6">${inner}</div>`;

const crumbs = (items: Array<[string, string]>) => ({
  "@context": "https://schema.org",
  "@type": "BreadcrumbList",
  itemListElement: items.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${SITE}${path}` })),
});

const faqLd = (qa: Array<{ q: string; a: string }>) => ({
  "@context": "https://schema.org",
  "@type": "FAQPage",
  mainEntity: qa.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })),
});

const faqHtml = (qa: Array<{ q: string; a: string }>) =>
  qa.length ? `<section><h2>Questions</h2>${qa.map((f) => `<h3>${esc(f.q)}</h3><p>${esc(f.a)}</p>`).join("")}</section>` : "";

/** Who runs 10IS and how to reach them. The address appears only once COMPANY_POSTAL_ADDRESS is set. */
const organization = () => {
  const company = companyInfo();
  return {
    "@context": "https://schema.org",
    "@type": "Organization",
    "@id": ORG_ID,
    name: SITE_NAME,
    url: SITE,
    logo: `${SITE}/icons/icon-512.png`,
    email: company.email,
    contactPoint: {
      "@type": "ContactPoint",
      contactType: "customer support",
      email: company.email,
      url: `${SITE}/contact`,
      availableLanguage: ["English"],
    },
    parentOrganization: {
      "@type": "Organization",
      name: company.name,
      url: company.website,
      ...(company.postalAddress ? { address: company.postalAddress } : {}),
    },
    sameAs: [company.website],
  };
};

const website = {
  "@context": "https://schema.org",
  "@type": "WebSite",
  "@id": `${SITE}/#website`,
  name: SITE_NAME,
  url: SITE,
  publisher: { "@id": ORG_ID },
};

/** Primary links every crawlable page carries, so nothing public is more than two clicks deep. */
function footerLinks(extra: string[] = []) {
  return `<nav aria-label="10IS">${ul([
    a("/stringers", "Find a tennis stringer near you"),
    a("/setup", "Free string and tension setup"),
    a("/rackets", "Racket catalog"),
    a("/strings", "Tennis strings compared"),
    a("/tools/string-tension", "String tension calculator"),
    a("/tools/restring-frequency", "How often to restring"),
    a("/shop/new", "Open your stringing shop"),
    a("/business", "10IS for business"),
    a("/pricing", "Pricing"),
    a("/how-we-rank", "How we rank"),
    a("/about", "About 10IS"),
    a("/contact", "Contact"),
    ...extra,
  ])}</nav>`;
}

function page(p: Partial<SeoPage> & Pick<SeoPage, "title" | "description" | "canonical">): SeoPage {
  return { status: 200, index: true, jsonLd: [], body: "", ...p, description: clip(p.description, 160) };
}

function noindex(title: string, status = 200): SeoPage {
  return { status, title, description: "10IS: Find the right strings for your tennis racket.", canonical: null, index: false, jsonLd: [], body: "" };
}

export const NOT_FOUND = (): SeoPage => ({
  ...noindex("Page not found · 10IS", 404),
  body: shell(`<h1>Page not found</h1><p>This page doesn't exist.</p>${footerLinks()}`),
});

// ─── Static pages ───────────────────────────────────────────────────────────

const STATIC: Record<string, () => SeoPage> = {
  "/": () =>
    page({
      title: "10IS: Find the right strings for your tennis racket",
      description:
        "Get the right strings and tension for your racket, your game and your arm. Track every restring, get reminded when strings go dead, and book a stringer near you.",
      canonical: "/",
      jsonLd: [
        organization(),
        website,
        {
          "@context": "https://schema.org",
          "@type": "WebApplication",
          name: SITE_NAME,
          url: SITE,
          applicationCategory: "SportsApplication",
          operatingSystem: "Any (web, installable)",
          offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
          publisher: { "@id": ORG_ID },
        },
      ],
      body: shell(
        `<h1>Find the right strings for your racket</h1>
<p>Answer a few quick questions and get your string and tension. Free, no account needed. Then 10IS finds the nearest stringer and reminds you before your strings go dead.</p>
<h2>What you can do</h2>${ul([
          `${a("/setup", "Get a free string and tension setup")} for any of 140+ rackets in 60 seconds.`,
          `${a("/stringers", "Find a racket stringer near you")}: every stringer nearby, nearest first. Book the ones on 10IS online.`,
          `${a("/tools/restring-frequency", "Find out when to restring")}, based on how much you play.`,
          `${a("/rackets/compare", "Compare rackets")} side by side: power, control, spin and comfort.`,
          `${a("/tools/string-tension", "Work out your string tension")}, mains and crosses.`,
          `${a("/rackets", "Look up your racket")}: head size, pattern, stiffness and recommended tension.`,
          `${a("/shop/new", "String rackets? Open your shop on 10IS")}, free.`,
        ])}${footerLinks()}`,
      ),
    }),
  "/setup": () =>
    page({
      title: "Free tennis string & tension recommendation for your racket | 10IS",
      description:
        "Answer a few questions about your racket, swing and arm and get a string setup in 60 seconds: string type, gauge and tension, with arm-safe defaults and the reasons why.",
      canonical: "/setup",
      jsonLd: [crumbs([["10IS", "/"], ["String setup", "/setup"]])],
      body: shell(
        `<h1>Get your string setup</h1><p>Pick your racket, tell us how you play and whether your arm complains, and 10IS recommends a string, gauge and tension, with alternatives and the reasoning behind each. Free, no account needed.</p>${footerLinks()}`,
      ),
    }),
  "/pricing": () =>
    page({
      title: "Pricing: free, Pro and Club plans | 10IS",
      description: `Setups, reminders and saved stringers are free. Pro unlocks unlimited rackets and full restring history for ${PLANS.pro.annualPrice} a year; Club adds the live AI technician.`,
      canonical: "/pricing",
      jsonLd: [crumbs([["10IS", "/"], ["Pricing", "/pricing"]])],
      body: shell(
        `<h1>Pricing</h1><p>Free to start. Pro unlocks unlimited rackets and full history for ${esc(PLANS.pro.annualPrice)} a year. Club adds the live AI technician for ${esc(PLANS.club.annualPrice)} a year.</p>${ul(PLANS.pro.features.map((f) => esc(f)))}${footerLinks()}`,
      ),
    }),
  "/business": () =>
    page({
      title: "Tennis stringing shop software, free | 10IS for Business",
      description: `Take restring bookings online, run your queue one-handed and see every customer's racket history. Free for ${FREE_SHOP_MONTHLY_BOOKINGS} app bookings a month. Shops can't pay to rank higher.`,
      canonical: "/business",
      jsonLd: [crumbs([["10IS", "/"], ["For business", "/business"]]), faqLd(BUSINESS_FAQ)],
      body: shell(
        `<h1>10IS for business</h1><p>For stringers and pro shops: an online booking page players nearby find, a job queue built for one hand, and every racket's history. ${a("/shop/new", "Open your shop free")}.</p>${faqHtml(BUSINESS_FAQ)}${footerLinks()}`,
      ),
    }),
  "/shop/new": () =>
    page({
      title: "Open your tennis stringing shop on 10IS (free)",
      description: `Two short steps on your phone: players nearby book restrings online, see live status, and come back when their reminder fires. Free for ${FREE_SHOP_MONTHLY_BOOKINGS} app bookings a month, unlimited walk-ins.`,
      canonical: "/shop/new",
      jsonLd: [crumbs([["10IS", "/"], ["For business", "/business"], ["Open your shop", "/shop/new"]])],
      body: shell(
        `<h1>Open your stringing shop</h1><p>Two short steps on your phone. Free for your first ${FREE_SHOP_MONTHLY_BOOKINGS} app bookings every month, with unlimited walk-ins. Players near you find you by distance, nearest first; nobody can pay to rank higher.</p>${ul([
          "A booking page players find, with your prices and turnaround.",
          "A queue for one hand: one tap to move a job on, live status for the player.",
          "Racket history per customer: your notes and past jobs on each customer's racket.",
        ])}${footerLinks()}`,
      ),
    }),
  "/how-we-rank": () =>
    page({
      title: "How we rank stringers and strings | 10IS",
      description: "Stringers are listed nearest first and strings are recommended on fit alone. No shop, brand or plan can pay for position. Here is exactly how 10IS orders things.",
      canonical: "/how-we-rank",
      jsonLd: [crumbs([["10IS", "/"], ["How we rank", "/how-we-rank"]])],
      body: shell(`<h1>How we rank</h1><p>Stringers near you are ordered by distance only. A shop's plan never moves it. String recommendations are made on fit before any commercial data is seen.</p>${footerLinks()}`),
    }),
  "/about": () =>
    page({
      title: "About 10IS by Hevini Sporting",
      description: "10IS is a tennis app by Hevini Sporting: string setups tuned to your racket and arm, restring reminders, and stringers near you.",
      canonical: "/about",
      jsonLd: [organization(), crumbs([["10IS", "/"], ["About", "/about"]])],
      body: shell(`<h1>About 10IS</h1><p>10IS is built by Hevini Sporting for players who want their strings right and their stringer close.</p>${footerLinks()}`),
    }),
  // Example data only, so search engines stay out of it.
  "/courts": () => ({ ...noindex("Book a court: preview · 10IS"), body: shell(`<h1>Book a court: coming soon</h1><p>This is a preview with an example club. Court booking isn't open yet.</p>${footerLinks()}`) }),
  "/contact": () => {
    const company = companyInfo();
    return page({
      title: "Contact 10IS | Hevini Sporting",
      description: `10IS is run by ${company.name}. Email ${company.email} about your account, billing, refunds or a booking, or to report a security issue.`,
      canonical: "/contact",
      jsonLd: [
        organization(),
        { "@context": "https://schema.org", "@type": "ContactPage", url: `${SITE}/contact`, name: "Contact 10IS", about: { "@id": ORG_ID } },
        crumbs([["10IS", "/"], ["Contact", "/contact"]]),
      ],
      body: shell(
        `<h1>Contact 10IS</h1><p>10IS is built and run by ${esc(company.name)} (${a(company.website, company.website.replace(/^https:\/\//, ""))}). Email ${a(`mailto:${company.email}`, company.email)} about your account, billing, refunds or a booking.</p>${
          company.postalAddress ? `<p>Postal address: ${esc(company.postalAddress)}</p>` : ""
        }<p>Paid plans are billed by Stripe and can be canceled any time from your account; see the ${a("/terms#refunds", "refund policy")}.</p>${footerLinks()}`,
      ),
    });
  },
  "/privacy": () => page({ title: "Privacy policy | 10IS", description: "How 10IS handles your data: what we keep, why, and how to export or delete it.", canonical: "/privacy", body: shell(`<h1>Privacy policy</h1>${footerLinks()}`) }),
  "/terms": () => page({ title: "Terms of service | 10IS", description: "The terms for using 10IS.", canonical: "/terms", body: shell(`<h1>Terms of service</h1>${footerLinks()}`) }),
};


/** Signed-in, transactional or one-off pages: rendered for people, kept out of search. */
const PRIVATE = [
  /^\/admin(\/|$)/, /^\/account/, /^\/bag(\/|$)/, /^\/bookings/, /^\/shop(\/(?!new$)|$)/, /^\/brand(\/|$)/, /^\/login/, /^\/signup/,
  /^\/forgot-password/, /^\/reset-password/, /^\/unsubscribe/, /^\/payment-success/, /^\/feedback/, /^\/recommendation\//, /^\/r\//, /^\/onboarding/,
];

// ─── Stringers ──────────────────────────────────────────────────────────────

async function ratingsFor(ids: number[]) {
  if (!ids.length) return new Map<number, { avg: number | null; count: number }>();
  const rows = await db
    .select({ shopId: bookings.shopId, avg: sql<number | null>`avg(${bookings.rating})::float`, count: sql<number>`count(${bookings.rating})::int` })
    .from(bookings)
    .where(inArray(bookings.shopId, ids))
    .groupBy(bookings.shopId);
  return new Map(rows.map((r) => [r.shopId, { avg: r.avg ? Math.round(r.avg * 10) / 10 : null, count: r.count }]));
}

function shopLd(s: Shop, rating?: { avg: number | null; count: number }) {
  return {
    "@context": "https://schema.org",
    "@type": "LocalBusiness",
    "@id": `${SITE}${shopPath(s)}#shop`,
    name: s.name,
    url: `${SITE}${shopPath(s)}`,
    description: s.tagline ?? s.bio ?? `Tennis racket stringing${s.city ? ` in ${s.city}` : ""}. Book online on 10IS.`,
    ...(s.phone ? { telephone: s.phone } : {}),
    ...(s.address || s.city || s.zip
      ? {
          address: {
            "@type": "PostalAddress",
            ...(s.address ? { streetAddress: s.address } : {}),
            ...(s.city ? { addressLocality: s.city } : {}),
            ...(s.state ? { addressRegion: s.state } : {}),
            ...(s.zip ? { postalCode: s.zip } : {}),
            addressCountry: "US",
          },
        }
      : {}),
    priceRange: `From ${usd(s.labourCents)} labor`,
    makesOffer: {
      "@type": "Offer",
      itemOffered: { "@type": "Service", name: "Tennis racket restringing", serviceType: "Racket stringing" },
      price: (s.labourCents / 100).toFixed(2),
      priceCurrency: "USD",
    },
    ...(rating?.avg && rating.count > 0 ? { aggregateRating: { "@type": "AggregateRating", ratingValue: rating.avg, ratingCount: rating.count, bestRating: 5, worstRating: 1 } } : {}),
  };
}

/** Disclosure for a shop run by the team behind 10IS (Hevini). Shown, never ranked on. */
export const RUN_BY_10IS = "Run by the team behind 10IS";

const shopLine = (s: Shop, extra = "") =>
  `${a(shopPath(s), s.name)}${s.city ? `, ${esc(s.city)}` : ""}: from ${usd(s.labourCents)} labor, ${turnaround(s.turnaroundHours)} turnaround${extra}${
    s.affiliatedWith10is ? ` · <strong>${RUN_BY_10IS}</strong>` : ""
  }`;

async function stringersPage(): Promise<SeoPage> {
  const cities = await listCities();
  return page({
    title: "Tennis racket stringing near me: find & book a stringer | 10IS",
    description: "Every tennis stringer near you, nearest first. Book shops on 10IS online in two taps, see prices and turnaround, and invite the rest. Shops can't pay to rank higher.",
    canonical: "/stringers",
    jsonLd: [crumbs([["10IS", "/"], ["Stringers", "/stringers"]])],
    body: shell(
      `<h1>Book a tennis stringer near you</h1><p>Share your location or type a ZIP code and see every racket stringer nearby, nearest first. Shops on 10IS take bookings online with live status; for the rest, send an invite.</p>${
        cities.length ? `<h2>Stringers by city</h2>${ul(cities.map((c) => `${a(c.path, `Racket stringing in ${c.city}, ${c.state}`)} (${c.shops} on 10IS)`))}` : ""
      }<p>${a("/stringers/all", "Every shop on 10IS, A to Z")}</p>${footerLinks()}`,
    ),
  });
}

async function allShopsPage(): Promise<SeoPage> {
  const rows = (await db.select().from(shops).orderBy(asc(shops.name))).filter((s) => !s.isDemo && s.listed);
  return page({
    title: "Every tennis stringing shop on 10IS, A to Z",
    description: `${rows.length || "All"} stringing shops that take bookings through 10IS, with labor prices and turnaround. Listed A to Z; shops can't pay to rank higher.`,
    canonical: "/stringers/all",
    jsonLd: [
      crumbs([["10IS", "/"], ["Stringers", "/stringers"], ["All shops", "/stringers/all"]]),
      { "@context": "https://schema.org", "@type": "ItemList", itemListElement: rows.slice(0, 200).map((s, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}${shopPath(s)}`, name: s.name })) },
    ],
    body: shell(`<h1>Every shop on 10IS</h1>${ul(rows.map((s) => shopLine(s)))}${footerLinks()}`),
  });
}

async function shopPage(slug: string): Promise<SeoPage> {
  const [s] = await db.select().from(shops).where(eq(shops.slug, slug.toLowerCase()));
  if (!s) return NOT_FOUND();
  // Hidden by an admin (e.g. outside the US): gone from search, no details shown.
  if (!s.listed) {
    return { ...noindex(`${s.name} · 10IS`, 404), body: shell(`<h1>${esc(s.name)}</h1><p>This shop isn't listed on 10IS.</p><p>${a("/stringers", "Find a stringer near you")}</p>${footerLinks()}`) };
  }
  const rating = (await ratingsFor([s.id])).get(s.id);
  const where = [s.city, s.state].filter(Boolean).join(", ");
  const cityLink = s.city && s.state ? cityPath({ city: s.city, state: s.state }) : null;
  return page({
    title: `${s.name}: tennis racket stringing${s.city ? ` in ${s.city}${s.state ? `, ${s.state}` : ""}` : ""} | 10IS`,
    description: `Book a restring with ${s.name}${where ? ` in ${where}` : ""} on 10IS. Labor from ${usd(s.labourCents)}, ${turnaround(s.turnaroundHours)} turnaround, live status until it's ready.${s.tagline ? ` ${s.tagline}` : ""}`,
    canonical: shopPath(s),
    // Demo listings are for showing the product, not for search.
    index: !s.isDemo,
    ogType: "profile",
    jsonLd: s.isDemo
      ? []
      : [
          shopLd(s, rating),
          crumbs([["10IS", "/"], ["Stringers", "/stringers"], ...(cityLink && s.city ? [[`${s.city}, ${s.state}`, cityLink] as [string, string]] : []), [s.name, shopPath(s)]]),
        ],
    body: shell(
      `<h1>${esc(s.name)}</h1>${s.affiliatedWith10is ? `<p><strong>${RUN_BY_10IS}.</strong> Listed by distance like every other shop.</p>` : ""}${s.tagline ? `<p>${esc(s.tagline)}</p>` : ""}${s.bio ? `<p>${esc(s.bio)}</p>` : ""}${ul(
        [
          `Labor from ${usd(s.labourCents)} per racket, plus string`,
          `Usual turnaround: ${turnaround(s.turnaroundHours)}`,
          s.address || where ? `Drop off: ${esc([s.address, where, s.zip].filter(Boolean).join(", "))}` : "",
          s.phone ? `Phone: ${esc(s.phone)}` : "",
          s.certifications ? `Certifications: ${esc(s.certifications)}` : "",
          s.machine ? `Machine: ${esc(s.machine)}` : "",
          s.openingHours ? `Hours: ${esc(s.openingHours)}` : "",
          s.acceptingBookings ? "Taking bookings on 10IS" : "Not taking online bookings right now",
        ].filter(Boolean),
      )}${cityLink && s.city ? `<p>${a(cityLink, `More stringers near ${s.city}`)}</p>` : ""}${footerLinks()}`,
    ),
  });
}

async function cityStringersPage(state: string, city: string): Promise<SeoPage> {
  return cityPageFor(await cityPage(state, city));
}

async function cityPageFor(c: CityPage | null): Promise<SeoPage> {
  if (!c) return NOT_FOUND();
  const ratings = await ratingsFor(c.shops.map((x) => x.shop.id));
  const f = cityFacts(c.shops);
  const label = c.country === "US" ? `${c.city}, ${c.state}` : `${c.city}, ${c.stateName}`;
  const km = distanceUnitFor(c.country) === "km";
  const dist = (mi: number) => (km ? `${Math.round(milesToKm(mi))} km` : `${mi} mi`);
  const radius = km ? `${Math.round(milesToKm(CITY_RADIUS_MILES))} km` : `${CITY_RADIUS_MILES} miles`;
  const qa = cityFaq(c.city, f);
  return page({
    title: `Tennis racket stringing in ${label}: book a stringer | 10IS`,
    description: c.shops.length
      ? `${c.shops.length} tennis stringer${c.shops.length === 1 ? "" : "s"} on 10IS within ${radius} of ${label}${f.minLabourCents != null ? `, labor from ${priceShort(f.minLabourCents, f.currency)}` : ""}. Nearest first, book online, live status.`
      : `Find a tennis racket stringer near ${label}: every stringer nearby, nearest first, with online booking where available.`,
    canonical: c.indexable ? c.path : null,
    index: c.indexable,
    jsonLd: c.indexable
      ? [
          crumbs([["10IS", "/"], ["Stringers", "/stringers"], [label, c.path]]),
          {
            "@context": "https://schema.org",
            "@type": "ItemList",
            name: `Tennis stringers near ${label}`,
            itemListOrder: "https://schema.org/ItemListOrderAscending",
            itemListElement: c.shops.map((x, i) => ({ "@type": "ListItem", position: i + 1, item: shopLd(x.shop, ratings.get(x.shop.id)) })),
          },
          faqLd(qa),
        ]
      : [],
    body: shell(
      `<h1>Tennis racket stringing in ${esc(label)}</h1><p>${
        c.shops.length
          ? `${c.shops.length} shop${c.shops.length === 1 ? "" : "s"} on 10IS within ${radius} of ${esc(label)}, nearest first.`
          : `No shops on 10IS near ${esc(label)} yet.`
      } ${a(`/stringers?near=${encodeURIComponent(label)}`, `See every stringer near ${c.city}`)}.</p>${ul(c.shops.map((x) => shopLine(x.shop, ` (${dist(x.distanceMiles)})`)))}${faqHtml(qa)}${
        c.nearby.length ? `<h2>Nearby cities</h2>${ul(c.nearby.map((n) => a(n.path, `Stringers in ${n.city}${n.country === "US" ? `, ${n.state}` : ""}`)))}` : ""
      }<p>${a("/shop/new", `String rackets in ${c.city}? Open your shop on 10IS`)}</p>${footerLinks()}`,
    ),
  });
}

// ─── Rackets, strings, brands ───────────────────────────────────────────────

async function racketsPage(): Promise<SeoPage> {
  const all = await db.select().from(rackets).orderBy(asc(rackets.brand), asc(rackets.model));
  return page({
    title: "Tennis racket specs & string tension for 140+ frames | 10IS",
    description: `Head size, string pattern, weight, stiffness and recommended tension for ${all.length} current tennis rackets, and what to string each one with.`,
    canonical: "/rackets",
    jsonLd: [crumbs([["10IS", "/"], ["Rackets", "/rackets"]])],
    body: shell(`<h1>Racket catalog</h1><p>Specs for each frame, with the recommended string tension where the maker gives one.</p>${ul(all.map((r) => a(racketPath(r), `${r.brand} ${r.model}`)))}${footerLinks()}`),
  });
}

async function compareRacketsPage(): Promise<SeoPage> {
  const { catalog, profiles } = await catalogProfiles();
  // Same rule as the in-app picker: a frame counts only with at least two independent play sources.
  const profiled = catalog.filter((r) => profiles.get(r.id)?.coverage !== "limited").sort((x, y) => `${x.brand} ${x.model}`.localeCompare(`${y.brand} ${y.model}`));
  return page({
    title: "Compare tennis rackets: how they actually play | 10IS",
    description: `Put two or three rackets side by side: power, control, spin, comfort, feel, swing and forgiveness, scored from player reviews and measured specs, with every source cited. ${profiled.length} frames have play profiles.`,
    canonical: "/rackets/compare",
    jsonLd: [crumbs([["10IS", "/"], ["Rackets", "/rackets"], ["Compare", "/rackets/compare"]])],
    body: shell(
      `<h1>Compare rackets</h1><p>How each frame actually plays: contact, feedback and vibration, swing, forgiveness, and who it suits. Scores come from public reviews and measured specs, summarized in our own words, with sources listed.</p><h2>Frames with play profiles</h2>${ul(
        profiled.map((r) => a(`/rackets/compare?ids=${r.id}`, `${r.brand} ${r.model}`)),
      )}<p>${a("/rackets", "All rackets")}</p>${footerLinks()}`,
    ),
  });
}

async function racketPage(param: string): Promise<SeoPage> {
  const id = leadingId(param);
  const [r] = id ? await db.select().from(rackets).where(eq(rackets.id, id)) : [];
  if (!r) return NOT_FOUND();
  const path = racketPath(r);
  if (`/rackets/${param}` !== path) return { ...noindex(r.model), status: 301, redirect: path };
  const name = `${r.brand} ${r.model}`;
  const tension = racketTension(r);
  const shown = racketSpecs(r);
  const qa = racketFaq(r);
  return page({
    title: `${name} specs & string tension${r.stringPattern ? ` (${r.stringPattern})` : ""} | 10IS`,
    description: `${name}: ${[r.headSize ? `${r.headSize} sq in head` : "", r.stringPattern ? `${r.stringPattern} pattern` : "", r.weightUnstrung ? `${r.weightUnstrung} g` : "", r.stiffnessRa ? `RA ${r.stiffnessRa}` : ""].filter(Boolean).join(", ")}${tension ? `. Recommended tension ${tension}` : ""}. Get a free string setup for it.`,
    canonical: path,
    ogType: "product",
    // No Product markup: we don't sell rackets, and Product without offers or reviews is flagged invalid.
    jsonLd: [
      crumbs([["10IS", "/"], ["Rackets", "/rackets"], [name, path]]),
      ...(qa.length ? [faqLd(qa)] : []),
    ],
    body: shell(
      `<h1>${esc(name)}</h1><p>Specs and string tension for the ${esc(name)}.</p><dl>${shown.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join("")}</dl>${faqHtml(qa)}<p>${a(`/setup?racketId=${r.id}`, `Get a free string setup for the ${name}`)}</p><p>${a(
        "/rackets",
        "All rackets",
      )}</p>${footerLinks()}`,
    ),
  });
}

async function stringPage(param: string): Promise<SeoPage> {
  const id = leadingId(param);
  const [row] = id && /^\d+$/.test(param) ? await db.select({ s: strings, brand: brands }).from(strings).leftJoin(brands, eq(brands.id, strings.brandId)).where(eq(strings.id, id)) : [];
  if (!row || !row.s.active) return NOT_FOUND();
  const s = row.s;
  const name = `${s.brandName} ${s.model}`;
  const offers = await db
    .select({ priceCents: retailOffers.priceCents, inStock: retailOffers.inStock })
    .from(retailOffers)
    .innerJoin(brands, eq(brands.id, retailOffers.retailerId))
    .where(and(eq(retailOffers.stringId, s.id), eq(brands.claimed, true)));
  const [rating] = await db
    .select({ avg: sql<number | null>`avg(${stringSignals.rating})::float`, players: sql<number>`count(distinct ${stringSignals.playerHash})::int` })
    .from(stringSignals)
    .where(and(eq(stringSignals.stringId, s.id), eq(stringSignals.kind, "rated")));
  // Real players' ratings only (same k-anonymity rule as the page). Never with seeded demo data switched on.
  const rated =
    process.env.SEED_DEMO !== "1" && rating && rating.players >= K_ANONYMITY && rating.avg ? { avg: Math.round(rating.avg * 10) / 10, n: rating.players } : null;
  const prices = offers.map((o) => o.priceCents);
  const scores: Array<[string, number | null]> = [
    ["Comfort", s.comfort], ["Spin", s.spin], ["Control", s.control], ["Power", s.power], ["Durability", s.durability],
  ];
  return page({
    title: `${name} tennis string: specs, feel & tension | 10IS`,
    description: clip(
      `${name}, ${s.family}${s.gauges ? `, gauges ${s.gauges}` : ""}${s.stiffness ? `, stiffness ${s.stiffness} lb/in` : ""}. ${s.description ?? "How it plays, who it suits and what tension to string it at."}`,
      160,
    ),
    canonical: stringPath(s),
    ogType: "product",
    jsonLd: [
      // Product only when there's something Google accepts with it: real offers or a real rating.
      ...(prices.length || rated ? [{
        "@context": "https://schema.org",
        "@type": "Product",
        name,
        brand: { "@type": "Brand", name: s.brandName },
        category: `Tennis string (${s.family})`,
        ...(s.description ? { description: s.description } : {}),
        additionalProperty: [
          { "@type": "PropertyValue", name: "Type", value: s.family },
          ...(s.gauges ? [{ "@type": "PropertyValue", name: "Gauges", value: s.gauges }] : []),
          ...(s.stiffness ? [{ "@type": "PropertyValue", name: "Stiffness", value: `${s.stiffness} lb/in` }] : []),
          ...scores.filter(([, v]) => v != null).map(([k, v]) => ({ "@type": "PropertyValue", name: k, value: `${v}/10` })),
        ],
        ...(prices.length
          ? { offers: { "@type": "AggregateOffer", priceCurrency: "USD", lowPrice: (Math.min(...prices) / 100).toFixed(2), highPrice: (Math.max(...prices) / 100).toFixed(2), offerCount: prices.length } }
          : {}),
        ...(rated ? { aggregateRating: { "@type": "AggregateRating", ratingValue: rated.avg, ratingCount: rated.n, bestRating: 5, worstRating: 1 } } : {}),
      }] : []),
      crumbs([["10IS", "/"], ...(row.brand && !row.brand.isDemo ? [[row.brand.name, brandPath(row.brand)] as [string, string]] : []), [name, stringPath(s)]]),
    ],
    body: shell(
      `<h1>${esc(name)}</h1><p>${esc(s.description ?? `${s.family} tennis string.`)}</p><dl><dt>Type</dt><dd>${esc(s.family)}</dd>${s.gauges ? `<dt>Gauges</dt><dd>${esc(s.gauges)}</dd>` : ""}${scores
        .filter(([, v]) => v != null)
        .map(([k, v]) => `<dt>${k}</dt><dd>${v}/10</dd>`)
        .join("")}</dl>${row.brand && !row.brand.isDemo ? `<p>${a(brandPath(row.brand), `More from ${row.brand.name}`)}</p>` : ""}<p>${a(`/stringers?string=${s.id}&book=1`, `Book a restring with ${name}`)}</p>${footerLinks()}`,
    ),
  });
}

async function brandPage(slug: string): Promise<SeoPage> {
  const [b] = await db.select().from(brands).where(eq(brands.slug, slug.toLowerCase()));
  if (!b) return NOT_FOUND();
  const list = await db.select().from(strings).where(and(eq(strings.brandId, b.id), eq(strings.active, true))).orderBy(asc(strings.model));
  const index = !b.isDemo && (list.length > 0 || !!b.about);
  return page({
    title: `${b.name} tennis strings: specs and ratings | 10IS`,
    description: b.tagline ?? `${b.name} on 10IS: ${list.length} string${list.length === 1 ? "" : "s"} with specs, feel and where to restring with them.`,
    canonical: index ? brandPath(b) : null,
    index,
    jsonLd: index
      ? [
          { "@context": "https://schema.org", "@type": "Brand", name: b.name, url: `${SITE}${brandPath(b)}`, ...(b.website ? { sameAs: [b.website] } : {}) },
          crumbs([["10IS", "/"], [b.name, brandPath(b)]]),
        ]
      : [],
    body: shell(`<h1>${esc(b.name)}</h1>${b.about ? `<p>${esc(b.about)}</p>` : ""}${ul(list.map((s) => a(stringPath(s), `${s.brandName} ${s.model}`)))}${footerLinks()}`),
  });
}


// ─── Strings, guides and free tools ─────────────────────────────────────────

async function activeStrings() {
  return db.select().from(strings).where(eq(strings.active, true)).orderBy(asc(strings.brandName), asc(strings.model));
}

async function stringsIndexPage(): Promise<SeoPage> {
  const list = await activeStrings();
  const byFamily = new Map<string, typeof list>();
  for (const s of list) byFamily.set(s.family, [...(byFamily.get(s.family) ?? []), s]);
  return page({
    title: `Tennis strings compared: ${list.length} strings rated for comfort, spin & control | 10IS`,
    description: `Compare ${list.length} tennis strings from Luxilon, Babolat, Solinco, Yonex, Wilson, Head, Tecnifibre and more, rated for comfort, spin, control, power and durability. Brands can't pay to rank.`,
    canonical: "/strings",
    jsonLd: [
      crumbs([["10IS", "/"], ["Strings", "/strings"]]),
      { "@context": "https://schema.org", "@type": "ItemList", itemListElement: list.map((x, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}${stringPath(x)}`, name: `${x.brandName} ${x.model}` })) },
    ],
    body: shell(
      `<h1>Tennis strings compared</h1><p>${list.length} strings rated by 10IS for comfort, spin, control, power and durability. Brands can't pay to be listed or to move up.</p><h2>Guides</h2>${ul(
        GUIDES.map((g) => a(`/strings/best/${g.slug}`, g.title)),
      )}${[...byFamily.entries()].map(([fam, xs]) => `<h2>${esc(fam[0].toUpperCase() + fam.slice(1))}</h2>${ul(xs.map((x) => a(stringPath(x), `${x.brandName} ${x.model}`)))}`).join("")}${footerLinks()}`,
    ),
  });
}

async function guidePage(slug: string): Promise<SeoPage> {
  const g = guideBySlug(slug);
  if (!g) return NOT_FOUND();
  const top = rankForGuide(await activeStrings(), g.key);
  const qa = guideFaq(g, top);
  const path = `/strings/best/${g.slug}`;
  return page({
    title: `${g.title} | 10IS`,
    description: clip(`${g.intro} Our top picks: ${top.slice(0, 3).map((x) => `${x.brandName} ${x.model}`).join(", ")}.`, 160),
    canonical: path,
    jsonLd: [
      crumbs([["10IS", "/"], ["Strings", "/strings"], [g.h1, path]]),
      {
        "@context": "https://schema.org",
        "@type": "ItemList",
        name: g.title,
        itemListOrder: "https://schema.org/ItemListOrderDescending",
        itemListElement: top.map((x, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}${stringPath(x)}`, name: `${x.brandName} ${x.model}` })),
      },
      faqLd(qa),
    ],
    body: shell(
      `<h1>${esc(g.h1)}</h1><p>${esc(g.intro)}</p><p>${esc(g.tip)}</p><ol>${top.map((x) => `<li>${a(stringPath(x), `${x.brandName} ${x.model}`)} (${esc(x.family)})</li>`).join("")}</ol>${faqHtml(qa)}<h2>More guides</h2>${ul(
        GUIDES.filter((o) => o.slug !== g.slug).map((o) => a(`/strings/best/${o.slug}`, o.title)),
      )}${footerLinks()}`,
    ),
  });
}

function toolPage(kind: "tension" | "frequency"): SeoPage {
  const tension = kind === "tension";
  const path = tension ? "/tools/string-tension" : "/tools/restring-frequency";
  const qa = tension ? TENSION_FAQ : FREQUENCY_FAQ;
  const title = tension ? "Tennis string tension calculator: what tension should I use?" : "How often should I restring my tennis racket? Calculator";
  return page({
    title: `${title} | 10IS`,
    description: tension
      ? "Free tennis string tension calculator. Enter your racket's range, string type, swing and goals, and get a mains and crosses tension with the reasons why, in lbs and kg."
      : "Free restring calculator: how often to restring your tennis racket based on hours played and string type, with the reasons why. Polyester lasts about 20 hours of play.",
    canonical: path,
    jsonLd: [
      crumbs([["10IS", "/"], [tension ? "String tension calculator" : "Restring calculator", path]]),
      { "@context": "https://schema.org", "@type": "WebApplication", name: title, url: `${SITE}${path}`, applicationCategory: "SportsApplication", operatingSystem: "Any", offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } },
      faqLd(qa),
    ],
    body: shell(`<h1>${esc(title)}</h1>${faqHtml(qa)}<p>${a("/setup", "Get a full string setup for your racket")}</p>${footerLinks()}`),
  });
}

// ─── Router ─────────────────────────────────────────────────────────────────

/** The SEO page for a request path (no query string). Never throws: a failure falls back to the plain app shell. */
export async function seoFor(rawPath: string): Promise<SeoPage> {
  const path = rawPath.length > 1 ? rawPath.replace(/\/+$/, "") : rawPath;
  let m: RegExpExecArray | null;
  if (STATIC[path]) return STATIC[path]();
  if (path === "/stringers") return stringersPage();
  // /shops is the same finder (kept for old links): one canonical URL for it.
  if (path === "/shops") return { ...(await stringersPage()), canonical: "/stringers" };
  if (path === "/stringers/all") return allShopsPage();
  if ((m = /^\/stringers\/([a-z]{2})\/([a-z0-9-]+)$/i.exec(path))) return cityStringersPage(m[1], m[2].toLowerCase());
  if ((m = /^\/([a-z]{2})\/stringers\/([a-z0-9-]+)$/i.exec(path))) return cityPageFor(await worldCityPage(m[1], m[2].toLowerCase()));
  if ((m = /^\/shops\/([^/]+)$/.exec(path))) return shopPage(decodeURIComponent(m[1]));
  if (path === "/rackets") return racketsPage();
  if (path === "/rackets/compare") return compareRacketsPage();
  if ((m = /^\/rackets\/([^/]+)$/.exec(path))) return racketPage(m[1]);
  if (path === "/strings") return stringsIndexPage();
  if ((m = /^\/strings\/best\/([a-z-]+)$/.exec(path))) return guidePage(m[1]);
  if ((m = /^\/strings\/([^/]+)$/.exec(path))) return stringPage(m[1]);
  if (path === "/tools/string-tension") return toolPage("tension");
  if (path === "/tools/restring-frequency") return toolPage("frequency");
  if ((m = /^\/brands\/([^/]+)$/.exec(path))) return brandPage(decodeURIComponent(m[1]));
  if (PRIVATE.some((re) => re.test(path))) return noindex("10IS");
  return NOT_FOUND();
}

/**
 * Every screen in the redesign gallery: who is looking, where, and what to do before the picture.
 * Used by script/design/shoot.mjs (pictures) and script/design/gallery.mjs (the page).
 *
 * who: guest | player (Pro, busy bag) | free (overdue racket) | fresh (brand-new account)
 *      | stringer | brand | retailer | admin | freshshop (signed in, no shop)
 */
const click = (sel, opts) => async (p) => {
  await p.locator(sel).first().click({ timeout: 6000, ...opts });
  await p.waitForTimeout(900);
};
const name = (role, re, n = 0) => async (p) => {
  const el = p.getByRole(role, { name: re }).nth(n);
  await el.click({ timeout: 3000 }).catch(() => el.click({ timeout: 6000, force: true })); // a live 3D racket keeps the page from ever counting as still
  await p.waitForTimeout(900);
};
const seq = (...fs) => async (p, ctx) => {
  for (const f of fs) await f(p, ctx);
};
const fill = (label, v) => async (p) => p.getByLabel(label).first().fill(v);
const chip = (re) => async (p) => {
  await p.locator("main").getByRole("button", { name: re }).first().click({ timeout: 6000, force: true }); // force: a live 3D racket keeps the page from ever counting as still
  await p.waitForTimeout(700);
};
/** What happens after "Save it to my bag" and joining: the same setup, now in a new account. */
const saveRun = async (p) => {
  const id = await p.evaluate(async () => {
    const [racket] = await (await fetch("/api/rackets/search?q=Pure%20Aero%2098")).json();
    const body = { racketId: racket.id, level: "intermediate", playstyle: "baseliner", goals: ["spin"], swingSpeed: "medium", injuryRisk: "elbow", frequency: "3-4", experience: "5-10", spin: "heavy", feel: "muted", preferredType: "hybrid", stringHistory: "", tensionHistory: "" };
    return (await (await fetch("/api/recommend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json()).runId;
  });
  if (!id) throw new Error("no setup came back");
  await p.goto(new URL(`/recommendation/${id}?save=1`, p.url()).href);
  await p.getByRole("dialog").waitFor({ timeout: 15000 });
  await p.waitForTimeout(1200);
};
const setupTo = (n) => async (p) => {
  const picks = [/don.t know/i, /Intermediate/i, /2.5 years/i, /baseliner|baseline/i, /heavy/i, /^\s*spin/i, /crisp/i, /moderate/i, /no pain/i, /3.4/];
  for (let i = 0; i < n; i++) {
    await p.locator("main section button").filter({ hasText: picks[i] }).first().click({ timeout: 6000 });
    if (i === 0 || i === 5) await p.locator("main button").filter({ hasText: /^Next/ }).first().click({ timeout: 6000 });
    await p.waitForTimeout(900);
  }
};

const CLAIM = { firstName: "Sam", racketLabel: "Wilson Blade 98", mains: "Solinco Hyper-G", crosses: null, gauge: "17", tensionMains: 51, tensionCrosses: 49, status: "done", strungAt: "2026-12-10T12:00:00Z", shop: { name: "Baseline Stringworks", slug: "baseline-stringworks", city: "Portland" }, claimed: false, mine: false, racketId: null, ownShop: false };
const PAID = { tier: "pro", user: "ME", perk: { state: "live", member: true, code: "EXAMPLE-CODE-1234", href: "https://hevini.com", unlocksAt: null, ended: false, welcome: null } };

export const GROUPS = [
  ["path", "New: from first visit to paying", "The front page starts the string finder itself. After the answer, people are asked to save it, and then to go Pro."],
  ["start", "First visit", "Someone who has never signed in."],
  ["join", "Joining and signing in", "Short forms with one button each."],
  ["player", "A player's home and bag", "The everyday screens for a signed-in player."],
  ["setup", "String setup", "The questions, the answer and the feedback."],
  ["find", "Finding and booking a stringer", "From search to a booked restring."],
  ["catalog", "Rackets, strings and tools", "The catalog anyone can browse."],
  ["account", "Account and plans", "Settings, prices and payment."],
  ["shop", "The stringer's shop", "What a stringer sees behind the counter."],
  ["business", "For business and brands", "Pages for shops and string companies."],
  ["info", "About, contact and legal", "Plain reading pages."],
  ["admin", "Your command center", "Only you see these."],
  ["states", "Empty, loading and error screens", "What people see when there is nothing yet, or something goes wrong."],
];

/** [id, group, who, path, title, one-line note, { act, fail, hold, viewport }] */
export const SCREENS = [
  // ── From first visit to paying
  ["front", "path", "guest", "/", "Front page", "The first question is already on the page. Below it, a button for each tool, then joining, then Pro."],
  ["front-brand", "path", "guest", "/", "Tap a brand, then a racket", "Nobody has to type. Tapping a racket goes straight to question 2.", { act: name("button", /^Babolat$/), sheet: true }],
  ["front-level", "path", "guest", "/setup?racketId={racket}&start=2", "Question 2 comes next", "The racket they picked stays at the top."],
  ["result", "path", "guest", "/recommendation/{run}", "The answer", "Free, no account. The red button saves it. The Pro card sits under it."],
  ["join-save", "path", "guest", "/signup?next=%2Frecommendation%2F{run}%3Fsave%3D1", "Join to save it", "It says what they get. The player or stringer choice is gone here, because we already know."],
  ["join-saved", "path", "fresh", "/", "Back to the answer, racket filled in", "One tap puts the racket in their bag. Before, they landed on an empty bag.", { act: saveRun, sheet: true }],
  ["join-pro", "path", "guest", "/signup?next=%2Fpricing%3Fbuy%3Dpro", "Join to get Pro", "Step 1 of 2. Payment opens by itself after this."],

  // ── First visit
  ["menu", "start", "guest", "/", "Menu", "Everything the five tabs leave out, as one list.", { act: name("button", /^menu$/i), sheet: true }],
  ["courts", "start", "guest", "/courts", "Book a court (preview)", "Still a preview. Nothing here can be booked."],
  ["claim", "start", "guest", "/r/sample", "Link from a stringer", "What a customer sees after a stringer sends them their racket.", { mock: { "/api/claim/sample": CLAIM } }],

  // ── Join
  ["login", "join", "guest", "/login", "Log in", "Two fields and one button."],
  ["signup", "join", "guest", "/signup", "Join free", "Player or stringer, then the form."],
  ["signup-stringer", "join", "guest", "/signup?as=stringer", "Join as a stringer", "The same form with the stringer side picked."],
  ["forgot", "join", "guest", "/forgot-password", "Forgot password", "One field."],
  ["forgot-sent", "join", "guest", "/forgot-password", "Reset link sent", "The stamp-style check from the brief.", { mock: { "/api/auth/forgot": { message: "If that email has an account, a link is on its way." } }, act: async (p) => { await p.locator("input[type=email]").fill("player@example.com"); await p.locator("main form button[type=submit]").click(); await p.waitForTimeout(1500); } }],
  ["reset", "join", "guest", "/reset-password?token=example", "Choose a new password", "Reached from the email link."],
  ["unsubscribe", "join", "guest", "/unsubscribe?token=example", "Email preferences", "Reached from the link at the bottom of an email.", { mock: { "/api/email/unsubscribe": { email: "player@example.com", hasAccount: true, unsubscribedAll: false, categories: { marketing: false, reminders: true } } } }],
  ["unsubscribe-bad", "states", "guest", "/unsubscribe?token=example", "Old unsubscribe link", "Shown when the link no longer works."],

  // ── Player
  ["home", "player", "player", "/", "Home", "The days left is the one number that matters. Everything else is quiet."],
  ["home-late", "player", "free", "/", "Home, strings overdue", "Same screen when the date has passed."],
  ["home-left", "player", "player", "/", "Home, time left", "Nothing is late, so the number is black and the dots count down.", { act: async (p) => { await p.locator("main").getByRole("button", { name: /match racket/i }).first().dispatchEvent("click"); await p.waitForTimeout(1500); } }],
  ["bag", "player", "player", "/bag", "My bag", "Every racket, most urgent first."],
  ["racket", "player", "player", "/bag/{bag}", "One racket", "Its strings, its dates and its history."],
  ["log", "player", "player", "/bag", "Log a restring", "Slides up from the bottom.", { act: chip(/log/i), sheet: true }],
  ["add", "player", "player", "/bag?add=1", "Add a racket", "Slides up from the bottom.", { sheet: true }],
  ["bookings", "player", "player", "/bookings", "My bookings", "Where each racket is right now."],
  ["courts-player", "player", "player", "/courts", "Book a court, signed in", "The same preview with the sign-up for launch news."],

  // ── Setup
  ["setup", "setup", "guest", "/setup", "Question 1: your racket", "One question per screen."],
  ["setup-level", "setup", "guest", "/setup", "Question 2: your level", "Big rows that are easy to tap.", { act: setupTo(1) }],
  ["setup-goals", "setup", "guest", "/setup", "A question with several answers", "The picked answer turns solid black.", { act: setupTo(5) }],
  ["setup-arm", "setup", "guest", "/setup", "Arm pain question", "Asked plainly, because it changes the answer.", { act: setupTo(8) }],
  ["setup-building", "setup", "guest", "/setup", "Working out the answer", "The ring fills and the words shimmer.", { hold: /\/api\/recommend$/, act: async (p) => { await setupTo(10)(p); await p.getByRole("button", { name: /build my setup/i }).click(); await p.waitForTimeout(1500); } }],
  ["result-player", "setup", "player", "/recommendation/{runPlayer}", "Your setup, signed in", "Adds saving and booking."],
  ["feedback", "setup", "player", "/feedback?run={runPlayer}", "How did it play?", "Five taps and an optional note."],

  // ── Find
  ["stringers", "find", "guest", "/stringers", "Find a stringer", "One search box."],
  ["stringers-near", "find", "player", "/stringers", "Stringers near you", "Nearest first, with prices.", { act: async (p) => {
      const box = p.locator("main input").first();
      if (await box.count()) { await box.fill("97201"); await box.press("Enter"); await p.waitForTimeout(1500); }
    } }],
  ["stringers-mine", "find", "player", "/stringers?tab=mine", "Your stringers", "The people you already use."],
  ["shops-all", "find", "guest", "/stringers/all", "Every shop", "The full list."],
  ["city", "find", "guest", "/stringers/or/portland", "Stringers in one city", "The page search engines find."],
  ["city-uk", "find", "guest", "/gb/stringers/liverpool", "A city with no shops yet", "Outside the US, in pounds."],
  ["shop", "find", "guest", "/shops/baseline-stringworks", "A stringer's page", "Price, speed and reviews before anything else."],
  ["booking", "find", "player", "/shops/baseline-stringworks", "Book a restring", "Racket, string, tension, time.", { act: name("button", /book/i), sheet: true }],
  ["booking-guest", "find", "guest", "/shops/baseline-stringworks", "Book a restring, signed out", "What a visitor sees when they press Book.", { act: name("button", /book/i), sheet: true }],

  // ── Catalog
  ["rackets", "catalog", "guest", "/rackets", "Racket catalog", "Search, filter, compare."],
  ["racket-page", "catalog", "guest", "/rackets/{racket}", "A racket", "Your 3D racket, then the facts."],
  ["compare", "catalog", "guest", "/rackets/compare?ids={racket},{racket2}", "Compare rackets", "Two or three side by side."],
  ["compare-empty", "catalog", "guest", "/rackets/compare", "Compare, nothing picked", "Starts with one clear step."],
  ["strings", "catalog", "guest", "/strings", "Strings compared", "Every string with the same five scores."],
  ["strings-best", "catalog", "guest", "/strings/best/arm-comfort", "Best strings for a sore arm", "One of five short guides."],
  ["string", "catalog", "guest", "/strings/{string}", "A string", "Scores, price and where to buy."],
  ["brand-page", "catalog", "guest", "/brands/northline", "A string brand", "Uses the brand's own color once."],
  ["tension", "catalog", "guest", "/tools/string-tension", "Tension calculator", "One number, live as you type."],
  ["frequency", "catalog", "guest", "/tools/restring-frequency", "How often to restring", "Same layout as the tension tool."],

  // ── Account
  ["account", "account", "player", "/account", "Account", "A plain settings list."],
  ["account-free", "account", "free", "/account", "Account, free plan", "Adds one quiet upgrade card."],
  ["account-profile", "account", "player", "/account?tab=profile", "Your details", "Name, location and how you play. One red button: Save."],
  ["account-plan", "account", "player", "/account?tab=plan", "Your plan", "What you have and when it renews."],
  ["account-notifications", "account", "player", "/account?tab=notifications", "Notifications", "Switches, with the reason under each."],
  ["account-history", "account", "player", "/account?tab=history", "Setup history", "Every past recommendation."],
  ["account-password", "account", "player", "/account?tab=password", "Password", "One form."],
  ["account-data", "account", "player", "/account?tab=data", "Your data", "Download or delete everything."],
  ["pricing", "account", "guest", "/pricing", "Plans", "Prices are unchanged."],
  ["pricing-player", "account", "player", "/pricing", "Plans, signed in", "Marks the plan you have."],
  ["paid", "account", "player", "/payment-success?session_id=example", "After paying", "One check mark that draws itself.", { mock: { "/api/checkout/verify": PAID } }],

  // ── Shop
  ["shop-queue", "shop", "stringer", "/shop", "Today's queue", "What to string next, at the top."],
  ["shop-job", "shop", "stringer", "/shop", "One job", "Everything needed at the machine.", { act: async (p) => { await p.locator('main button[aria-label*="Daniel"], main button[aria-label*="Tom"], main button[aria-label*="Aisha"]').first().click(); await p.waitForTimeout(900); }, sheet: true }],
  ["shop-walkin", "shop", "stringer", "/shop", "Add a walk-in", "For someone standing at the counter.", { act: name("button", /walk-in/i), sheet: true }],
  ["shop-machine", "shop", "stringer", "/shop", "Machine mode", "Huge numbers you can read from the machine.", { act: async (p) => {
      await p.locator('main button[aria-label*="Tom"]').first().click(); await p.waitForTimeout(800);
      await p.getByRole("button", { name: /machine/i }).last().click(); await p.waitForTimeout(900);
    }, sheet: true }],
  ["shop-customers", "shop", "stringer", "/shop/customers", "Customers", "Who came in, and what they use."],
  ["shop-insights", "shop", "stringer", "/shop/insights", "Shop numbers", "One question per chart."],
  ["shop-settings", "shop", "stringer", "/shop/settings", "Shop settings", "Grouped like phone settings."],
  ["shop-billing", "shop", "stringer", "/shop/billing", "Shop plan", "Prices are unchanged."],
  ["shop-account", "shop", "stringer", "/account", "A stringer's account", "The player account with the shop tab bar."],
  ["shop-bag", "shop", "stringer", "/bag", "A stringer's own bag", "Stringers play too."],
  ["shop-new", "shop", "freshshop", "/shop/new", "Open your shop", "Two short steps."],

  // ── Business
  ["business", "business", "guest", "/business", "10IS for business", "Pick your kind of business, then the plain facts."],
  ["rank", "business", "guest", "/how-we-rank", "How we rank", "The promise that nobody can buy a better spot."],
  ["brand-overview", "business", "brand", "/brand", "Brand portal", "How a string company sees its numbers."],
  ["brand-catalogue", "business", "brand", "/brand?tab=catalogue", "Brand: catalog", "Their strings."],
  ["brand-sponsored", "business", "brand", "/brand?tab=sponsored", "Brand: sponsored", "Always labeled as an ad to players."],
  ["brand-samples", "business", "brand", "/brand?tab=samples", "Brand: samples", "Free string programs."],
  ["brand-plan", "business", "brand", "/brand?tab=plan", "Brand: plan", "Prices are unchanged."],
  ["brand-offers", "business", "retailer", "/brand", "Retailer: offers", "A shop's price list."],
  ["brand-new", "business", "freshshop", "/brand/new", "Register a brand", "One form."],

  // ── Info
  ["about", "info", "guest", "/about", "About", "Reading width, large type."],
  ["contact", "info", "guest", "/contact", "Contact", "One form."],
  ["privacy", "info", "guest", "/privacy", "Privacy", "Words unchanged."],
  ["terms", "info", "guest", "/terms", "Terms", "Words unchanged."],

  // ── Admin
  ["admin", "admin", "admin", "/admin", "Command center", "The week at a glance."],
  ["admin-customers", "admin", "admin", "/admin/customers", "Customers", "Search and filter."],
  ["admin-customer", "admin", "admin", "/admin/customers/{customer}", "One customer", "Their history on one page."],
  ["admin-markets", "admin", "admin", "/admin/markets", "Markets", "Where players and shops are."],
  ["admin-revenue", "admin", "admin", "/admin/revenue", "Revenue", "Plans against money in."],
  ["admin-engagement", "admin", "admin", "/admin/engagement", "Engagement", "What people use."],
  ["admin-email", "admin", "admin", "/admin/email", "Email", "What was sent."],
  ["admin-investors", "admin", "admin", "/admin/investors", "Investors", "The numbers to share."],
  ["admin-setup", "admin", "admin", "/admin/setup", "Setup", "Switches and checks."],

  // ── States
  ["home-empty", "states", "fresh", "/", "Home, brand-new account", "One thing to do: add a racket."],
  ["bag-empty", "states", "fresh", "/bag", "Bag, nothing in it", "Says what goes here and how to start."],
  ["bookings-empty", "states", "fresh", "/bookings", "No bookings yet", "Points to finding a stringer."],
  ["mine-empty", "states", "fresh", "/stringers?tab=mine", "No saved stringers", "Says how to add one."],
  ["shop-none", "states", "fresh", "/shop", "Shop console without a shop", "Offers to open one."],
  ["home-loading", "states", "player", "/", "Home while loading", "The ring fills dot by dot.", { hold: /\/api\/bag$/ }],
  ["stringers-loading", "states", "player", "/stringers?tab=mine", "List while loading", "Gray shapes where the rows will be.", { hold: /\/api\/stringers\/saved/ }],
  ["home-error", "states", "player", "/", "Home can't load", "Says what happened, with one button.", { fail: /\/api\/bag$/ }],
  ["stringers-error", "states", "player", "/stringers", "Stringer search fails", "Keeps what you typed.", { fail: /\/api\/stringers\/(nearby|search)/, act: async (p) => {
      const box = p.locator("main input").first();
      if (await box.count()) { await box.fill("97201"); await box.press("Enter"); await p.waitForTimeout(2500); }
    } }],
  ["login-error", "states", "guest", "/login", "Wrong password", "The field shakes once, then says why.", { act: async (p) => {
      await p.locator('input[type="email"]').fill("player@example.com"); await p.locator('input[type="password"]').fill("not-the-password");
      await p.locator("main form button[type=submit]").click(); await p.waitForTimeout(1400);
    } }],
  ["signup-error", "states", "guest", "/signup", "Email already used", "Says what is wrong, right above the button.", { act: async (p) => {
      await p.locator('input[type="email"]').fill("player@example.com"); await p.locator('input[type="password"]').fill("demo-tennis-2026"); for (const [i, v] of ["Alex", "Kim"].entries()) await p.locator('main form input[type="text"], main form input:not([type])').nth(i).fill(v);
      await p.locator("main form button[type=submit]").click(); await p.waitForTimeout(1200);
    } }],
  ["racket-missing", "states", "player", "/bag/999999", "Racket not found", "A way back to the bag."],
  ["claim-bad", "states", "guest", "/r/nope", "Link that doesn't work", "Says who to ask."],
  ["recommendation-missing", "states", "guest", "/recommendation/999999", "Setup not found", "Start a new one."],
  ["not-found", "states", "guest", "/nowhere", "Page not found", "A way home."],
  ["offline", "states", "guest", "/offline.html", "No internet", "Shown by the phone app when it can't connect."],
].map(([id, group, who, path, title, note, opts]) => ({ id, group, who, path, title, note, ...opts }));

/**
 * Screens PR #36 ("New look for 10IS", live since 2026-12-15) already laid out again. The gallery shows
 * each of these twice, live and new, so the founder can choose. #36 reached the other screens only
 * through the shared colors, or not at all.
 */
export const PR36 = new Set([
  "front", "menu", "courts", "courts-player", "home", "home-late", "home-left", "home-empty", "home-loading", "home-error",
  "bag", "bag-empty", "shop-bag", "setup", "setup-level", "setup-goals", "setup-arm", "setup-building",
  "stringers", "stringers-near", "stringers-mine", "stringers-loading", "stringers-error", "mine-empty",
  "account", "account-free", "account-profile", "account-plan", "account-notifications", "account-history", "account-password", "account-data", "shop-account", "business", "contact",
]);

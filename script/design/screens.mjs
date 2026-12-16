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
  await p.getByRole(role, { name: re }).nth(n).click({ timeout: 6000 });
  await p.waitForTimeout(900);
};
const seq = (...fs) => async (p, ctx) => {
  for (const f of fs) await f(p, ctx);
};
const fill = (label, v) => async (p) => p.getByLabel(label).first().fill(v);
const chip = (re) => async (p) => {
  await p.locator("main").getByRole("button", { name: re }).first().click({ timeout: 6000 });
  await p.waitForTimeout(700);
};
const setupTo = (n) => async (p) => {
  const picks = [/not sure|don.t know/i, /^Intermediate/i, /2.5 years/i, /baseliner|baseline/i, /heavy/i, /^spin/i, /crisp|muted/i, /^medium/i, /^none|no pain|feels fine|^no/i, /3.4/];
  for (let i = 0; i < n; i++) {
    const main = p.locator("main");
    const b = main.getByRole("button", { name: picks[i] }).first();
    if (await b.count()) await b.click({ timeout: 4000 }).catch(() => {});
    await p.waitForTimeout(500);
    const next = main.getByRole("button", { name: /^(next|continue|skip)/i }).first();
    const heading = await main.locator("h1,h2").first().textContent();
    if ((await next.count()) && (await next.isEnabled())) await next.click({ timeout: 4000 }).catch(() => {});
    await p.waitForTimeout(550);
    void heading;
  }
};

export const GROUPS = [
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
  // ── First visit
  ["front", "start", "guest", "/", "Front page", "One headline, one red button. The racket is the only picture."],
  ["menu", "start", "guest", "/", "Menu", "Everything the five tabs leave out, as one list.", { act: name("button", /^menu$/i), sheet: true }],
  ["courts", "start", "guest", "/courts", "Book a court (preview)", "Still a preview. Nothing here can be booked."],
  ["claim", "start", "guest", "/r/{claim}", "Link from a stringer", "What a customer sees after a stringer sends them their racket."],

  // ── Join
  ["login", "join", "guest", "/login", "Log in", "Two fields and one button."],
  ["signup", "join", "guest", "/signup", "Join free", "Player or stringer, then the form."],
  ["signup-stringer", "join", "guest", "/signup?as=stringer", "Join as a stringer", "The same form with the stringer side picked."],
  ["forgot", "join", "guest", "/forgot-password", "Forgot password", "One field."],
  ["reset", "join", "guest", "/reset-password?token=example", "Choose a new password", "Reached from the email link."],
  ["unsubscribe", "join", "guest", "/unsubscribe?token=example", "Email preferences (bad link)", "Shown when an old unsubscribe link is opened."],

  // ── Player
  ["home", "player", "player", "/", "Home", "The days left is the one number that matters. Everything else is quiet."],
  ["home-late", "player", "free", "/", "Home, strings overdue", "Same screen when the date has passed."],
  ["home-left", "player", "player", "/", "Home, time left", "Nothing is late, so the number is black and the dots count down.", { act: chip(/match racket/i) }],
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
  ["result", "setup", "guest", "/recommendation/{run}", "Your setup", "The tension is the hero. The reasons follow."],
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
  ...["profile", "location", "play", "notifications", "plan", "security", "history", "privacy"].map((t) => [`account-${t}`, "account", "player", `/account?tab=${t}`, `Account: ${t}`, "One settings page.", { optional: true }]),
  ["pricing", "account", "guest", "/pricing", "Plans", "Prices are unchanged."],
  ["pricing-player", "account", "player", "/pricing", "Plans, signed in", "Marks the plan you have."],
  ["paid", "account", "player", "/payment-success", "After paying", "A single check mark."],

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
  ["signup-error", "states", "guest", "/signup", "Form mistakes", "Each mistake sits under its field.", { act: async (p) => {
      await p.locator('input[type="email"]').fill("player@example.com"); await p.locator('input[type="password"]').fill("short");
      await p.locator("main form button[type=submit]").click(); await p.waitForTimeout(1200);
    } }],
  ["racket-missing", "states", "player", "/bag/999999", "Racket not found", "A way back to the bag."],
  ["claim-bad", "states", "guest", "/r/nope", "Link that doesn't work", "Says who to ask."],
  ["recommendation-missing", "states", "guest", "/recommendation/999999", "Setup not found", "Start a new one."],
  ["not-found", "states", "guest", "/nowhere", "Page not found", "A way home."],
  ["offline", "states", "guest", "/offline.html", "No internet", "Shown by the phone app when it can't connect."],
].map(([id, group, who, path, title, note, opts]) => ({ id, group, who, path, title, note, ...opts }));

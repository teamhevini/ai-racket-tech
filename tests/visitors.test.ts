import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getApp, request, signUp, storage } from "./helpers";
import { db } from "../server/db";
import { sitePageViews, siteVisits, users, visitSalts } from "../shared/schema";
import { recordPlanChange } from "../server/plan-events";
import { browserOf, countryOfZone, deviceOf, isBot, sourceOf } from "../server/visits/classify";
import { dropOldSalts, noteSetupDone, noteSignup, recordHit, type Hit, type Who } from "../server/visits/record";
import { pageKey } from "../shared/site-pages";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";
const GOOGLEBOT = "Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const T = (s: string) => new Date(`2027-03-${s}Z`);
const who = (ip: string, ua: string, at: Date): Who => ({ ip, ua, now: at });
const view = (path: string, more: Partial<Hit> = {}): Hit => ({ kind: "view", path, acceptLanguage: "en-US", ownHost: "10is.app", ...more });
const clear = async () => {
  await db.delete(siteVisits);
  await db.update(users).set({ signupVisit: null });
};
const visits = () => db.select().from(siteVisits).orderBy(siteVisits.id);

beforeAll(async () => {
  await getApp(); // starts the database
  // Only the clock is fake, so the database and the web server run as usual.
  vi.useFakeTimers({ toFake: ["Date"], now: T("10T15:00:00") });
});
afterAll(() => void vi.useRealTimers());

describe("working out who a visit is", () => {
  it("spots bots and lets people through", () => {
    for (const ua of [IPHONE, ANDROID, MAC, "Mozilla/5.0 (Linux; Android 11; CUBOT P40) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36"]) expect(isBot(ua, { acceptLanguage: "en" }), ua).toBe(false);
    for (const ua of [GOOGLEBOT, "", "curl/8.4.0", "python-requests/2.31", MAC.replace("Chrome", "HeadlessChrome"), "facebookexternalhit/1.1"]) expect(isBot(ua, { acceptLanguage: "en" }), ua).toBe(true);
    expect(isBot(MAC, { acceptLanguage: "en", webdriver: true })).toBe(true);
    expect(isBot(MAC, {})).toBe(true);
  });

  it("names devices and browsers", () => {
    expect([deviceOf(IPHONE, true), deviceOf(ANDROID, true), deviceOf(MAC, false), deviceOf(MAC, true)]).toEqual(["phone", "phone", "computer", "tablet"]);
    expect([browserOf(IPHONE), browserOf(ANDROID), browserOf(`${IPHONE} Instagram 360.0`), browserOf(`${MAC} Edg/131.0`)]).toEqual(["Safari", "Chrome", "Instagram app", "Edge"]);
  });

  it("takes the country from the time zone, and says so when it can't", () => {
    const zones = { "America/New_York": "US", "America/Chicago": "US", "America/Los_Angeles": "US", "America/Toronto": "CA", "Europe/London": "GB", "Europe/Berlin": "DE", "Europe/Paris": "FR", "Europe/Madrid": "ES", "Asia/Calcutta": "IN", "Asia/Kolkata": "IN", "Australia/Sydney": "AU", "Asia/Tokyo": "JP", "America/Sao_Paulo": "BR", "America/Mexico_City": "MX" };
    for (const [z, c] of Object.entries(zones)) expect(countryOfZone(z), z).toBe(c);
    for (const z of ["UTC", "Not/AZone", "", undefined]) expect(countryOfZone(z)).toBeNull();
  });

  it("sorts sources into search, social, sites and our links", () => {
    const from = (referrer?: string, utm?: unknown, ua = MAC) => sourceOf({ referrer, utm, ua, ownHost: "10is.app" });
    expect(from("https://www.google.co.uk/")).toMatchObject({ type: "search", label: "Google" });
    expect(from("https://l.instagram.com/?u=x")).toMatchObject({ type: "social", label: "Instagram" });
    expect(from("https://t.co/abc")).toMatchObject({ type: "social", label: "X" });
    expect(from("https://tt.tennis-warehouse.com/index.php?q=private")).toEqual({ type: "site", label: "tt.tennis-warehouse.com", detail: null });
    expect(from("https://mail.google.com/")).toMatchObject({ type: "site", label: "mail.google.com" });
    expect([from("https://www.google.com.au/").label, from("https://uk.search.yahoo.com/").label, from("android-app://com.google.android.googlequicksearchbox/").label]).toEqual(["Google", "Yahoo", "Google"]);
    expect(from("https://notgoogle.com/")).toMatchObject({ type: "site", label: "notgoogle.com" });
    expect(from("https://google.com.evil.example/")).toMatchObject({ type: "site" });
    for (const r of [undefined, "", "junk", "https://10is.app/rackets", "https://www.10is.app/", "https://checkout.stripe.com/c/pay"]) expect(from(r)).toMatchObject({ type: "direct" });
    expect(from("https://l.instagram.com/", { source: "instagram", medium: "paid", campaign: "jan-ad" })).toEqual({ type: "link", label: "jan-ad", detail: "instagram · paid" });
    expect(from(undefined, undefined, `${IPHONE} Instagram 360.0`)).toMatchObject({ type: "social", label: "Instagram" });
  });

  it("never keeps an id, code or token from an address", () => {
    expect(["/", "/rackets/123", "/recommendation/88?x=1", "/r/SECRETCODE", "/reset-password?token=abc", "/stringers/tx/austin", "/rackets/compare", "/made/up/page"].map(pageKey)).toEqual(["home", "racket", "result", "claim", "password", "city", "compare", "not-found"]);
    expect([pageKey("/admin"), pageKey("/admin/command-centre")]).toEqual([null, null]);
  });
});

describe("recording visits", () => {
  beforeEach(clear);

  it("ends a visit after 30 minutes away", async () => {
    await recordHit(who("1.1.1.1", IPHONE, T("10T10:00:00")), view("/", { referrer: "https://www.google.com/" }));
    await recordHit(who("1.1.1.1", IPHONE, T("10T10:29:00")), view("/rackets"));
    await recordHit(who("1.1.1.1", IPHONE, T("10T11:00:00")), view("/pricing"));
    const v = await visits();
    expect(v.map((x) => [x.pageViews, x.landingPage, x.exitPage, x.source])).toEqual([[2, "home", "rackets", "Google"], [1, "pricing", "pricing", "Google"]]);
    expect(new Set(v.map((x) => x.visitorKey)).size).toBe(1);
  });

  it("keeps one visit across midnight and can't recognize the person later that day", async () => {
    await recordHit(who("2.2.2.2", MAC, T("08T23:50:00")), view("/"));
    await recordHit(who("2.2.2.2", MAC, T("09T00:10:00")), view("/rackets"));
    await recordHit(who("2.2.2.2", MAC, T("09T12:00:00")), view("/"));
    const v = await visits();
    expect(v.map((x) => x.pageViews)).toEqual([2, 1]);
    expect(v[0].visitorKey).not.toBe(v[1].visitorKey);
  });

  it("deletes a day's salt once the day is over", async () => {
    await recordHit(who("2.2.2.3", MAC, T("09T12:00:00")), view("/"));
    await dropOldSalts(T("10T00:30:00"));
    expect((await db.select().from(visitSalts).where(eq(visitSalts.day, "2027-03-09"))).length).toBe(1);
    await dropOldSalts(T("10T01:10:00"));
    expect((await db.select().from(visitSalts).where(eq(visitSalts.day, "2027-03-09"))).length).toBe(0);
  });

  it("opens one visit when two messages arrive together", async () => {
    await Promise.all(["/", "/rackets", "/pricing"].map((p) => recordHit(who("3.3.3.3", MAC, T("10T10:00:00")), view(p))));
    expect((await visits()).map((x) => x.pageViews)).toEqual([3]);
  });

  it("starts a new visit for a different tagged link, not for the same one", async () => {
    const ad = (campaign: string) => view("/", { utm: { source: "instagram", campaign } });
    await recordHit(who("4.4.4.4", IPHONE, T("10T10:00:00")), ad("a"));
    await recordHit(who("4.4.4.4", IPHONE, T("10T10:01:00")), ad("a"));
    await recordHit(who("4.4.4.4", IPHONE, T("10T10:02:00")), ad("b"));
    expect((await visits()).map((x) => [x.source, x.pageViews])).toEqual([["a", 2], ["b", 1]]);
  });

  it("only believes time that could have passed", async () => {
    const w = (at: string) => who("5.5.5.5", MAC, T(at));
    await recordHit(w("10T10:00:00"), view("/"));
    await recordHit(w("10T10:00:20"), { kind: "time", seconds: 20 });
    await recordHit(w("10T10:00:21"), { kind: "time", seconds: 3000 });
    expect((await visits())[0].seconds).toBe(26);
  });

  it("takes our own device out, including what it did before logging in", async () => {
    await recordHit(who("6.6.6.6", MAC, T("10T10:00:00")), view("/"));
    await recordHit(who("6.6.6.6", MAC, T("10T10:01:00")), view("/rackets", { isAdmin: true }));
    await recordHit(who("6.6.6.7", MAC, T("10T10:01:00")), view("/", { team: true }));
    await recordHit(who("6.6.6.8", GOOGLEBOT, T("10T10:01:00")), view("/"));
    expect((await visits()).map((x) => x.excluded)).toEqual(["team", "team", "bot"]);
  });
});

describe("the counting address", () => {
  beforeEach(clear);
  const post = async (body: object | string, headers: Record<string, string> = {}) => {
    const res = await request(await getApp()).post("/api/visit").set({ "User-Agent": IPHONE, "Accept-Language": "en-US", Host: "10is.app", "Content-Type": "application/json", ...headers }).send(body);
    await new Promise((r) => setTimeout(r, 150)); // it answers first and counts after
    return res;
  };

  it("counts a visit and stores no IP, browser string or address", async () => {
    const res = await post({ kind: "view", path: "/r/SECRETCODE?email=a@b.c", timeZone: "Europe/London", referrer: "https://site.example/private?q=secret" }, { "X-Forwarded-For": "203.0.113.77" });
    expect([res.status, res.text, res.headers["set-cookie"]]).toEqual([204, "", undefined]);
    const v = await visits();
    expect(v).toHaveLength(1);
    expect(v[0]).toMatchObject({ country: "GB", device: "phone", landingPage: "claim", source: "site.example", excluded: null });
    const everything = JSON.stringify([v, await db.select().from(sitePageViews), await db.select().from(visitSalts)]);
    for (const secret of ["203.0.113.77", "SECRETCODE", "a@b.c", "secret", "private", "Mozilla"]) expect(everything).not.toContain(secret);
  });

  it("tells people apart by Railway's X-Real-IP when it is there", async () => {
    for (const ip of ["198.51.100.1", "198.51.100.2", "198.51.100.1"]) await post({ kind: "view", path: "/" }, { "X-Real-IP": ip, "X-Forwarded-For": "100.64.0.9" });
    expect((await visits()).map((x) => x.pageViews)).toEqual([2, 1]);
  });

  it("ignores other sites, Admin pages and nonsense", async () => {
    await post({ kind: "view", path: "/" }, { Origin: "https://evil.example" });
    await post({ kind: "view", path: "/" }, { Origin: "null" });
    await post({ kind: "view", path: "/admin/command-centre" });
    await post({ kind: "delete" });
    await post({ kind: "time", seconds: 30 });
    expect(await visits()).toEqual([]);
  });

  it("marks a logged-in admin as ours and a member as signed in", async () => {
    const admin = await signUp();
    await storage.updateUser(admin.user.id, { isAdmin: true });
    const member = await signUp();
    await clear();
    for (const [p, ip] of [[admin, "9.9.9.1"], [member, "9.9.9.2"]] as const) await p.agent.post("/api/visit").set({ "User-Agent": MAC, "Accept-Language": "en", "X-Forwarded-For": ip }).send({ kind: "view", path: "/" });
    await new Promise((r) => setTimeout(r, 200));
    expect((await visits()).map((x) => [x.excluded, x.signedIn]).sort()).toEqual([[null, true], ["team", true]].sort());
  });

  it("follows one person from visit to setup to account over the real routes", async () => {
    const app = await getApp();
    const h = { "User-Agent": IPHONE, "Accept-Language": "en", "X-Forwarded-For": "9.9.9.3" };
    const agent = request.agent(app);
    await agent.post("/api/visit").set(h).send({ kind: "view", path: "/setup", utm: { source: "instagram", campaign: "jan" } });
    await new Promise((r) => setTimeout(r, 150));
    expect((await agent.post("/api/recommend").set(h).send({ racketId: null })).status).toBe(201);
    const email = `visit${Math.random()}@example.com`;
    expect((await agent.post("/api/auth/signup").set(h).send({ email, password: "correct-horse", firstName: "A", lastName: "B" })).status).toBe(201);
    expect((await visits())[0]).toMatchObject({ setupStarted: true, setupDone: true, signedUp: true });
    expect((await storage.getUserByEmail(email))!.signupVisit).toEqual({ day: "2027-03-10", source: "link|jan|instagram", setup: true });
  });

  it("never breaks a setup or a sign-up when counting fails", async () => {
    const broken = vi.spyOn(db, "insert").mockImplementation(() => { throw new Error("database down"); });
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      // A new day, so the salt has to be made and that fails.
      await noteSetupDone(who("7.7.7.7", MAC, T("20T10:00:00")));
      await noteSignup(who("7.7.7.7", MAC, T("20T10:00:00")), 1);
      expect((await post({ kind: "view", path: "/" }, { "X-Forwarded-For": "7.7.7.8" })).status).toBe(204);
    } finally {
      broken.mockRestore();
      quiet.mockRestore();
    }
  });
});

describe("the Visitors page", () => {
  let admin: Awaited<ReturnType<typeof signUp>>;
  const get = async (q = "") => {
    const res = await admin.agent.get(`/api/admin/cc/visitors${q}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body;
  };
  beforeAll(async () => {
    admin = await signUp();
    await storage.updateUser(admin.user.id, { isAdmin: true });
    await clear();
  });

  it("says when nothing has been counted yet", async () => {
    for (const r of ["today", "7d", "30d", "90d", "12m", "all"]) {
      const d = await get(`?range=${r}`);
      expect(d).toMatchObject({ startedAt: null, stopped: null, totals: { visitors: 0, visits: 0, views: 0, per: null, time: null, bounce: null } });
      expect(d.series.length).toBeGreaterThan(0);
    }
  });

  it("counts a known day exactly", async () => {
    const t = (hhmm: string, day = "10") => T(`${day}T${hhmm}:00`);
    // Two weeks back, so there is something to compare with.
    await recordHit(who("1.0.0.1", MAC, T("01T09:00:00")), view("/"));
    // Yesterday: two people by 3 pm, one after.
    await recordHit(who("1.0.0.2", MAC, t("09:00", "09")), view("/"));
    await recordHit(who("1.0.0.3", MAC, t("14:59", "09")), view("/"));
    await recordHit(who("1.0.0.4", MAC, t("15:01", "09")), view("/"));
    // Today. A: ad → setup → account → paid. 3 pages, 60 s.
    const a = who("1.0.1.1", IPHONE, t("10:00"));
    await recordHit(a, view("/", { utm: { source: "instagram", campaign: "ad" }, timeZone: "America/New_York" }));
    await recordHit({ ...a, now: t("10:01") }, { kind: "time", seconds: 60 });
    await recordHit({ ...a, now: t("10:02") }, view("/setup"));
    await noteSetupDone({ ...a, now: t("10:03") });
    await recordHit({ ...a, now: t("10:04") }, view("/recommendation/5"));
    const payer = await signUp();
    await noteSignup({ ...a, now: t("10:05") }, payer.user.id);
    await recordPlanChange({ subjectType: "user", subjectId: payer.user.id, fromPlan: "free", toPlan: "pro", source: "stripe" });
    // B: search, starts the setup and stops. Comes back later by typing the address.
    const b = who("1.0.1.2", ANDROID, t("11:00"));
    await recordHit(b, view("/", { referrer: "https://www.google.com/", timeZone: "Europe/London" }));
    await recordHit({ ...b, now: t("11:01") }, view("/setup"));
    await recordHit({ ...b, now: t("13:00") }, view("/", { timeZone: "Europe/London" }));
    // C: one page and gone. Here now.
    await recordHit(who("1.0.1.3", MAC, t("14:58")), view("/rackets/9", { timeZone: "UTC" }));
    // D: makes an account without a setup.
    const d0 = who("1.0.1.4", MAC, t("12:00"));
    await recordHit(d0, view("/signup"));
    const free = await signUp();
    await noteSignup({ ...d0, now: t("12:01") }, free.user.id);
    // E: a member who was logged in. F: a bot. G: us.
    await recordHit(who("1.0.1.5", MAC, t("12:30")), view("/bag", { signedIn: true }));
    await recordHit(who("1.0.1.6", GOOGLEBOT, t("12:30")), view("/"));
    await recordHit(who("1.0.1.7", MAC, t("12:30")), view("/", { team: true }));

    const d = await get("?range=today");
    expect(d.totals).toMatchObject({ visitors: 5, visits: 6, views: 9, per: 1.5, time: 0 });
    // One page and nothing else: B's second visit, C and E. D made an account.
    expect(d.totals.bounce).toBeCloseTo(50);
    expect(d.live).toEqual({ now: 1, today: 5, yesterday: 2 });
    expect(d.previous).toMatchObject({ visitors: 2, visits: 2 });
    expect(d.path).toEqual({ visited: 4, started: 2, got: 1, accounts: 1, paid: 1, direct: 1, members: 1 });
    expect(d.leftOut).toEqual({ bots: 1, team: 1 });
    expect(d.sources.map((s: any) => [s.type, s.label, s.visitors, s.setups, s.accounts, s.paid])).toEqual([["direct", "Typed in or unknown", 3, 0, 1, 0], ["link", "ad", 1, 1, 1, 1], ["search", "Google", 1, 0, 0, 0]]);
    expect(d.country).toEqual([{ key: "", visitors: 3 }, { key: "GB", visitors: 1 }, { key: "US", visitors: 1 }]);
    expect(d.device).toEqual([{ key: "computer", visitors: 3 }, { key: "phone", visitors: 2 }]);
    expect(d.pages.viewed.find((p: any) => p.key === "home").visitors).toBe(2);
    expect(d.pages.landed.find((p: any) => p.key === "racket")).toMatchObject({ label: "A racket page", visitors: 1 });
    // Hours that haven't happened are empty, not zero.
    expect(d.series).toHaveLength(24);
    expect(d.series[10].cur.visitors).toBe(1);
    expect(d.series[16].cur).toBeNull();
    expect(d.series[16].prev).toMatchObject({ visitors: 0 });
    expect(d.series[15].prev).toMatchObject({ visitors: 1 });
  });

  it("filters the whole page, and only splits paid by source", async () => {
    const ad = await get(`?range=today&only=source&value=${encodeURIComponent("link|ad|instagram")}`);
    expect(ad.totals.visitors).toBe(1);
    expect(ad.path).toMatchObject({ visited: 1, accounts: 1, paid: 1 });
    const phone = await get("?range=today&only=device&value=phone");
    expect(phone.totals.visitors).toBe(2);
    expect(phone.path.paid).toBeNull();
    expect((await get("?range=today&only=country&value=")).totals.visitors).toBe(3);
    // A filter that doesn't exist, and one that tries to be SQL.
    expect((await get("?range=today&only=constructor&value=x")).totals.visitors).toBe(5);
    expect((await get(`?range=today&only=device&value=${encodeURIComponent("' or 1=1 --")}`)).totals.visitors).toBe(0);
  });

  it("only compares with days that were counted", async () => {
    expect((await get("?range=30d")).compare).toBe(false);
    expect((await get("?range=30d")).previous).toBeNull();
    expect((await get("?range=today")).compare).toBe(true);
    expect((await get("?from=2027-03-09&to=2027-03-10")).totals.visitors).toBe(8);
  });

  it("warns when counting seems to have stopped", async () => {
    expect((await get()).stopped).toBeNull();
    const row = { visitorKey: "x", sourceType: "direct", source: "x", device: "phone", browser: "Safari", landingPage: "home", exitPage: "home" };
    await db.insert(siteVisits).values(Array.from({ length: 100 }, (_, i) => ({ ...row, visitorKey: `x${i}`, startedAt: T("09T10:00:00"), lastSeenAt: T("09T10:00:00"), pageViews: 0 })));
    vi.setSystemTime(T("11T20:00:00"));
    expect((await get()).stopped).toMatchObject({ hours: 29 });
    vi.setSystemTime(T("10T15:00:00"));
  });

  it("agrees with the numbers check", async () => {
    const res = await admin.agent.get("/api/admin/cc/reconcile");
    const mine = res.body.checks.filter((c: any) => c.group.startsWith("Visitors"));
    expect(mine.length).toBeGreaterThan(20);
    expect(mine.filter((c: any) => !c.ok)).toEqual([]);
  });

  it("answers with an error, and no data, when the database fails", async () => {
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    const real = db.execute.bind(db);
    const broken = vi.spyOn(db, "execute").mockImplementation(((q: any) => (JSON.stringify(q.queryChunks ?? "").includes("site_visits") ? Promise.reject(new Error("down")) : real(q))) as any);
    const res = await admin.agent.get("/api/admin/cc/visitors");
    broken.mockRestore();
    quiet.mockRestore();
    expect(res.status).toBe(500);
    expect(Object.keys(res.body)).toEqual(["message"]);
  });
});
